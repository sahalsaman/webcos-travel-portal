"use client";
import { Bot, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { Textarea } from "@/components/textarea";

type Message = { role: "assistant" | "user"; text: string };
export function AiAssistantChat() {
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: "Hello! I can help plan itineraries, improve package descriptions, suggest destinations, hotels, and operational next steps." }]);
  const [text, setText] = useState(""); const [loading, setLoading] = useState(false);
  const send = async () => { const prompt = text.trim(); if (!prompt || loading) return; setMessages((items) => [...items, { role: "user", text: prompt }]); setText(""); setLoading(true); try { const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "chat", prompt }) }); const body = await response.json(); if (!response.ok || !body.success) throw new Error(body.message || "AI could not respond"); setMessages((items) => [...items, { role: "assistant", text: body.data.text }]); } catch (error) { setMessages((items) => [...items, { role: "assistant", text: (error as Error).message }]); } finally { setLoading(false); } };
  return <Card className="overflow-hidden"><CardContent className="p-0"><div className="flex min-h-105 flex-col"><div className="flex items-center gap-3 border-b bg-primary/5 px-5 py-4"><span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Bot className="size-5" /></span><div><h2 className="font-semibold">Travel AI assistant</h2><p className="text-xs text-muted-foreground">Ask about destinations, packages, sales, or operations.</p></div></div><div className="flex-1 space-y-4 p-5">{messages.map((message, index) => <div key={index} className={message.role === "user" ? "ml-auto max-w-[82%] rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-sm text-primary-foreground" : "max-w-[82%] rounded-2xl rounded-tl-sm bg-secondary px-4 py-3 text-sm"}>{message.text}</div>)}{loading && <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-secondary px-4 py-3 text-sm">Thinking…</div>}</div><div className="border-t p-4"><div className="flex gap-3"><Textarea disabled={loading} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} rows={2} placeholder="Ask AI anything about your travel business…" /><Button type="button" size="icon" disabled={loading} onClick={() => void send()} aria-label="Send message"><Send className="size-4" /></Button></div></div></div></CardContent></Card>;
}
