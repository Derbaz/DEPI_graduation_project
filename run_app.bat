@echo off
cd /d "%~dp0"
echo Starting Smart Customer Support Triage & Multimodal RAG Platform...
.\.venv\Scripts\python.exe -m streamlit run app\streamlit_app.py
pause
