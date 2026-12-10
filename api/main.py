"""Task 5A: FastAPI REST Service exposing the Support Triage Pipeline."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.contracts import TicketInput
from src.pipeline import SupportTriagePipeline

app = FastAPI(
    title="DEPI Smart Customer Support Triage & Multimodal RAG API",
    version="2.0.0",
    description="Bilingual (Arabic + English) Ticket Triage, Policy RAG, Duplicate Detection & Multimodal Vision Check.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

pipeline = SupportTriagePipeline()


class TicketRequestSchema(BaseModel):
    ticket_id: str = Field(..., examples=["TCK-2001"])
    subject: str = Field(..., examples=["الأوردر وصل مكسور"])
    body: str = Field(..., examples=["استلمت الشحنة والكرتونة متدغدغة والشاشة مكسورة"])
    customer_id: str | None = Field(default=None, examples=["CUST-99"])
    attachment_path: str | None = Field(default=None, examples=["sample_damaged_box.jpg"])


@app.get("/api/v1/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "smart-support-triage"}


@app.post("/api/v1/triage")
def triage_ticket(payload: TicketRequestSchema) -> dict:
    ticket = TicketInput(
        ticket_id=payload.ticket_id,
        subject=payload.subject,
        body=payload.body,
        customer_id=payload.customer_id,
        attachment_path=payload.attachment_path,
    )
    decision = pipeline.run(ticket)
    return decision.to_dict()


@app.post("/api/v1/nlp/analyze")
def analyze_nlp_only(payload: TicketRequestSchema) -> dict:
    ticket = TicketInput(
        ticket_id=payload.ticket_id,
        subject=payload.subject,
        body=payload.body,
        customer_id=payload.customer_id,
    )
    nlp_res = pipeline.nlp.analyze(ticket)
    return {
        "ticket_id": ticket.ticket_id,
        "category": nlp_res.category.value,
        "priority": nlp_res.priority.value,
        "category_confidence": nlp_res.category_confidence,
        "detected_language": nlp_res.detected_language,
        "needs_human_review": nlp_res.needs_human_review,
        "model_used": nlp_res.model_used,
    }
