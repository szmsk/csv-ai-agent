<<<<<<< HEAD
# csv-ai-agent
=======
# 📊 CSV AI Agent

Upload any CSV file and ask questions in plain English. The agent writes Python (pandas + matplotlib), executes it, and shows you tables and charts — all powered by Claude AI.

## Features

- **Agentic AI**: Claude writes Python code, executes it, shows results
- **Auto-retry**: if code fails, agent fixes the error and retries automatically
- **Tables + Charts**: renders both data tables and matplotlib visualisations inline
- **Smart examples**: auto-generates relevant questions based on your column names
- **Dark terminal UI**: clean, professional look for a data tool

## Demo questions

- *"Show a bar chart of sales by region"*
- *"What is the trend of revenue over time?"*
- *"Which 5 products have the highest return rate?"*
- *"Show the distribution of customer ages"*
- *"Are there any missing values?"*
- *"Summary statistics for all numeric columns"*

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python · Flask |
| AI | Anthropic Claude API (`claude-sonnet-4-20250514`) |
| Data | pandas · matplotlib |
| Frontend | Vanilla HTML · CSS · JavaScript |

## Quick Start

```bash
git clone https://github.com/szmsk/csv-ai-agent.git
cd csv-ai-agent
pip install -r requirements.txt
python server.py
# → http://localhost:5000
```

Get a free API key at [console.anthropic.com](https://console.anthropic.com).

## How It Works

```
User uploads CSV
      ↓
pandas reads it → column schema sent to Claude
      ↓
User asks question in natural language
      ↓
Claude writes Python (pandas + matplotlib) code
      ↓
Flask executes code in sandbox
      ↓
Table + chart rendered inline in chat
      ↓
If error → Claude auto-fixes and retries
```

## Project Structure

```
csv-ai-agent/
├── server.py           # Flask + pandas + Claude API + code execution
├── requirements.txt
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
└── README.md
```

## Author

Built by **Szymon Kloskowski**

**Contact:** kloskowskiszymon@wp.pl
**GitHub:** [github.com/szmsk](https://github.com/szmsk)
**LinkedIn:** [linkedin.com/in/szymon-kloskowski](https://linkedin.com/in/szymon-kloskowski)

MIT License
>>>>>>> ba34a13 (Initial commit: AI Job Application Assistant)
