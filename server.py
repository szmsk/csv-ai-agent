"""
CSV AI Agent — Backend
Natural language → Python (pandas + matplotlib) → executed → results + chart
"""
import os, io, json, base64, traceback, re, time
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import anthropic
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker

app = Flask(__name__, static_folder='public', static_url_path='')
CORS(app)

# In-memory dataframe store
dataframes = {}   # key -> {"df": pd.DataFrame, "filename": str, "dtypes": dict}


# ── Helpers ────────────────────────────────────────────────────────────────

def df_info(df: pd.DataFrame) -> str:
    """Concise schema + sample for Claude context."""
    lines = [f"Shape: {df.shape[0]} rows × {df.shape[1]} cols"]
    lines.append("Columns:")
    for col in df.columns:
        dtype = str(df[col].dtype)
        sample = df[col].dropna().head(3).tolist()
        nulls  = df[col].isna().sum()
        lines.append(f"  {col!r} ({dtype}) — sample: {sample}" +
                     (f", nulls: {nulls}" if nulls else ""))
    return "\n".join(lines)


def safe_exec(code: str, df: pd.DataFrame) -> dict:
    """
    Execute agent-generated Python code safely.
    Returns {"table": [...], "columns": [...], "chart": "<base64 png>", "text": "..."}
    """
    fig_buf = io.BytesIO()
    result  = {"table": None, "columns": None, "chart": None, "text": None}

    # Matplotlib style
    plt.style.use('seaborn-v0_8-whitegrid')
    plt.rcParams.update({
        'font.family':  'DejaVu Sans',
        'axes.spines.top': False,
        'axes.spines.right': False,
        'figure.facecolor': '#faf8f4',
        'axes.facecolor':   '#faf8f4',
        'axes.edgecolor':   '#ddd8cc',
        'xtick.color':      '#5a5650',
        'ytick.color':      '#5a5650',
        'axes.labelcolor':  '#1a1714',
        'text.color':       '#1a1714',
    })

    namespace = {
        'pd': pd,
        'plt': plt,
        'df': df.copy(),
        '__result__': result,
        'fig_buf': fig_buf,
    }

    # Wrap code to capture output df + chart
    wrapped = f"""
import warnings
warnings.filterwarnings('ignore')
{code}
# Auto-capture: if a variable named 'result_df' exists, use it as table
if 'result_df' in dir():
    __result__['table']   = result_df.head(200).values.tolist()
    __result__['columns'] = list(result_df.columns)
# Auto-capture chart
if plt.get_fignums():
    plt.tight_layout()
    plt.savefig(fig_buf, format='png', dpi=130, bbox_inches='tight')
    plt.close('all')
    fig_buf.seek(0)
    import base64 as _b64
    __result__['chart'] = _b64.b64encode(fig_buf.read()).decode()
"""
    try:
        exec(wrapped, namespace)
        return namespace['__result__']
    except Exception as e:
        return {"error": f"{type(e).__name__}: {str(e)}\n\n{traceback.format_exc()[-800:]}"}


# ── Routes ─────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return send_from_directory('public', 'index.html')


@app.route('/api/upload', methods=['POST'])
def upload():
    if 'file' not in request.files:
        return jsonify({'error': 'No file'}), 400
    file = request.files['file']
    if not file.filename.lower().endswith('.csv'):
        return jsonify({'error': 'Only CSV files supported'}), 400
    try:
        df = pd.read_csv(file)
        key = str(abs(hash(file.filename + str(len(df)))))
        dataframes[key] = {'df': df, 'filename': file.filename}
        return jsonify({
            'key':      key,
            'filename': file.filename,
            'rows':     len(df),
            'cols':     len(df.columns),
            'columns':  list(df.columns),
            'info':     df_info(df),
            'sample':   json.loads(df.head(5).to_json(orient='records')),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ask', methods=['POST'])
def ask():
    data    = request.get_json()
    api_key = data.get('apiKey', '').strip()
    key     = data.get('key', '').strip()
    question = data.get('question', '').strip()

    if not api_key:  return jsonify({'error': 'API key required'}), 400
    if not key or key not in dataframes:
        return jsonify({'error': 'Dataset not found — re-upload CSV'}), 404
    if not question: return jsonify({'error': 'Question required'}), 400

    rec = dataframes[key]
    df  = rec['df']
    info = df_info(df)

    system = """You are an expert Python data analyst. Write clean pandas + matplotlib code to answer the user's question about their dataset.

Rules:
- The DataFrame is already loaded as `df`
- Import only: pandas as pd, matplotlib.pyplot as plt (already imported)
- For tables: assign result to `result_df` (a DataFrame)
- For charts: use plt.figure(), plt.plot() etc — chart is auto-captured
- Style charts with: clear title, axis labels, readable font sizes (14-16pt titles, 11pt ticks)
- Use color palette: ['#c9a84c','#b85c38','#5a7a5a','#1a1714','#9a9690']
- For bar charts: horizontal bars are more readable for many categories
- Never print() — it won't show
- Keep code concise and correct — it will be executed immediately
- Output ONLY the Python code, no explanation, no markdown fences"""

    user_msg = f"""Dataset: {rec['filename']}
{info}

Question: {question}

Write Python code to answer this question. Use result_df for tabular output and plt for charts."""

    try:
        client = anthropic.Anthropic(api_key=api_key)
        msg = client.messages.create(
            model='claude-sonnet-4-20250514',
            max_tokens=800,
            system=system,
            messages=[{'role': 'user', 'content': user_msg}]
        )
        code = msg.content[0].text.strip()
        code = re.sub(r'^```python\s*', '', code, flags=re.IGNORECASE)
        code = re.sub(r'^```\s*', '', code)
        code = re.sub(r'\s*```$', '', code).strip()

        t0  = time.time()
        out = safe_exec(code, df)
        ms  = round((time.time() - t0) * 1000)

        if 'error' in out:
            # Retry once with error context
            fix_msg = f"""The code produced an error:
{out['error']}

Original code:
{code}

Fix the error and return only the corrected Python code."""
            msg2 = client.messages.create(
                model='claude-sonnet-4-20250514',
                max_tokens=800,
                messages=[
                    {'role': 'user', 'content': user_msg},
                    {'role': 'assistant', 'content': code},
                    {'role': 'user', 'content': fix_msg},
                ]
            )
            code2 = msg2.content[0].text.strip()
            code2 = re.sub(r'```python|```', '', code2).strip()
            out = safe_exec(code2, df)
            code = code2

        if 'error' in out:
            return jsonify({'error': out['error'], 'code': code}), 400

        return jsonify({
            'code':    code,
            'table':   out.get('table'),
            'columns': out.get('columns'),
            'chart':   out.get('chart'),
            'ms':      ms,
        })

    except anthropic.AuthenticationError:
        return jsonify({'error': 'Invalid API key'}), 401
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/status')
def status():
    return jsonify({'status': 'ok'})


if __name__ == '__main__':
    print("📊 CSV AI Agent running on http://localhost:5000")
    app.run(debug=False, port=5000)
