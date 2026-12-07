import { BellRing, CalendarClock, FileBarChart, Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/card";

const reminders = [
  { title: "Payroll settlement", detail: "Review and send this month’s employee payroll to Finance Expenses.", icon: Wallet, due: "Monthly" },
  { title: "Monthly report", detail: "Generate and review monthly bookings, revenue and lead performance reports.", icon: FileBarChart, due: "Monthly" },
  { title: "Upcoming departures", detail: "Review traveler documents and supplier confirmations for upcoming packages.", icon: CalendarClock, due: "Weekly" },
];

export default function AdminReminderPage() { return <div className="space-y-6"><div><h1 className="text-2xl font-bold">Admin Reminder</h1><p className="text-muted-foreground">Operational reminders for your travel business.</p></div><div className="space-y-3">{reminders.map(({ title, detail, icon: Icon, due }) => <Card key={title}><CardContent className="flex items-start gap-4 p-5"><div className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="size-5" /></div><div className="flex-1"><div className="flex justify-between gap-3"><h2 className="font-bold">{title}</h2><span className="rounded-full bg-secondary px-2 py-1 text-xs">{due}</span></div><p className="mt-1 text-sm text-muted-foreground">{detail}</p></div></CardContent></Card>)}</div><p className="flex items-center gap-2 text-sm text-muted-foreground"><BellRing className="size-4"/>More automated reminders can be configured from your integrations.</p></div>; }
