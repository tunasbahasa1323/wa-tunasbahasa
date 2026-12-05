"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, CheckCheck, FileText, Image as ImageIcon,
  Inbox, LogOut, MapPin, Menu, MessageCircle, MoreVertical, PanelLeftClose, Paperclip, Phone, Search,
  Bell, BellOff, Send, Settings, Smile, Star, Tag, UserPlus, Users, X, Zap
} from "lucide-react";

type Conversation = { id?: string; name: string; message: string; time: string; phone?: string; email?: string; city?: string; country?: string; company?: string; relationships?: string[]; contactType?: "team" | "customer"; unread?: number; unreplied?: boolean; avatar: string; online?: boolean; label?: string };
type TeamMember = { id: string; name: string; role: string; department: string; email: string; phone: string; status: string; initials: string; color: string };

function getSessionHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const session = window.sessionStorage.getItem("central_management_session");
  return session ? { "x-central-session": session } : {};
}

function vapidKeyToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

const conversations: Conversation[] = [
  { name: "Priya Sharma", message: "Hi, do you have this in stock?", time: "10:24", unread: 1, avatar: "PS", online: true, label: "New Lead" },
  { name: "Rahul Mehta", message: "Thanks! When will it be delivered?", time: "09:41", unread: 1, unreplied: true, avatar: "RM" },
  { name: "Sneha Patel", message: "Can you share the price?", time: "Kemarin", avatar: "SP" },
  { name: "Vikram Singh", message: "I want to place an order", time: "Kemarin", avatar: "VS" },
  { name: "Neha Kapoor", message: "Great service!", time: "Sen", avatar: "NK" },
  { name: "Amit Verma", message: "Is COD available?", time: "Sen", avatar: "AV" },
  { name: "Pooja Iyer", message: "Can you share the catalogue?", time: "1 Okt", avatar: "PI" },
  { name: "Karan Malhotra", message: "Thanks for the support!", time: "30 Sep", avatar: "KM" },
  { name: "Riya Das", message: "Do you have a store in Dubai?", time: "30 Sep", avatar: "RD" },
  { name: "Arjun Nair", message: "Can I get a bulk discount?", time: "29 Sep", avatar: "AN" },
];

const quickReplyTemplates = [
  { name: "Sapaan awal", category: "Sales", body: "Halo {{nama}}, terima kasih sudah menghubungi Tunas Bahasa. Ada yang bisa kami bantu?" },
  { name: "Detail pengiriman", category: "Support", body: "Pesanan {{order}} sedang diproses dan akan dikirim dalam 2–3 hari kerja." },
];

const navItems = [
  { label: "Inbox", icon: Inbox },
  { label: "All Conversations", icon: MessageCircle }, { label: "Contacts", icon: Users },
  { label: "Templates", icon: FileText },
  { label: "Lead Baru", icon: UserPlus },
  { label: "Team", icon: Users }, { label: "Analytics", icon: Archive },
  { label: "Pengaturan", icon: Settings },
];

export default function Home() {
  const [selected, setSelected] = useState<Conversation>({ name: "Belum ada percakapan", message: "", time: "", phone: "", avatar: "-", online: false });
  const [inboxConversations, setInboxConversations] = useState<Conversation[]>([]);
  const [inboxRefreshKey, setInboxRefreshKey] = useState(0);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const messagesRequestRef = useRef(0);
  const conversationScrollRef = useRef<HTMLDivElement>(null);
  const attachmentRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentType, setAttachmentType] = useState<"image" | "raw" | "video" | "audio">("image");
  const [attachment, setAttachment] = useState<{ url: string; name: string; type: "image" | "document" | "video" | "audio" } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const notificationAudioRef = useRef<HTMLAudioElement | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [messages, setMessages] = useState<Array<{ body: string; direction: "inbound" | "outbound"; sent_at: string; message_type?: string; media_url?: string | null; sender_name?: string | null }>>([]);
  const [activeTab, setActiveTab] = useState("Contact");
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeNav, setActiveNav] = useState("Inbox");
  const [inboxFilter, setInboxFilter] = useState<"all" | "unread" | "unreplied">("all");
  const [conversationCounts, setConversationCounts] = useState({ all: 0, unread: 0, unreplied: 0 });
  const [showNewConversation, setShowNewConversation] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [toast, setToast] = useState("");
  const [note, setNote] = useState("");
  const [sessionEmployee, setSessionEmployee] = useState<{ id: string; name: string; email: string; role: string } | null>(null);
  const [accessAllowed, setAccessAllowed] = useState<boolean | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const hasLoadedCountsRef = useRef(false);
  const [authLoading, setAuthLoading] = useState(true);
  useEffect(() => {
    const updateViewport = () => setIsMobile(window.matchMedia("(max-width: 767px)").matches);
    updateViewport();
    window.addEventListener("resize", updateViewport);
    notificationAudioRef.current = new Audio("/audio-notif.wav");
    notificationAudioRef.current.preload = "auto";
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    if (!sessionEmployee || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    let cancelled = false;
    async function registerPush() {
      const configResponse = await fetch("/api/crm-data?resource=push-config", { headers: getSessionHeader() });
      const config = await configResponse.json() as { data?: { publicKey?: string } };
      if (cancelled || !config.data?.publicKey || localStorage.getItem("wa_crm_notifications") !== "enabled") return;
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyToUint8Array(config.data.publicKey) });
      await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify(subscription) });
    }
    const handleEnabled = () => void registerPush().catch(() => undefined);
    window.addEventListener("wa-crm-notifications-enabled", handleEnabled);
    void registerPush().catch(() => undefined);
    return () => { cancelled = true; window.removeEventListener("wa-crm-notifications-enabled", handleEnabled); };
  }, [sessionEmployee]);

  useEffect(() => {
    if (!sessionEmployee) return;
    fetch("/api/crm-data?resource=conversation-counts", { headers: getSessionHeader() }).then(async (response) => { const countResult = await response.json() as { data?: { all: number; unread: number; unreplied: number } }; if (countResult.data) { const previousUnread = conversationCounts.unread; const shouldPlayNotification = hasLoadedCountsRef.current && countResult.data.unread > previousUnread && localStorage.getItem("wa_crm_notifications") === "enabled"; if (shouldPlayNotification) { const audio = notificationAudioRef.current; if (audio) { audio.currentTime = 0; void audio.play().catch(() => undefined); } } hasLoadedCountsRef.current = true; setConversationCounts(countResult.data); } return fetch("/api/crm-data?resource=conversations", { headers: getSessionHeader() }); }).then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as { data?: Array<{ id: string; customer_name: string; customer_phone: string; employee_email?: string; employee_role?: string; unread?: number; latest_message?: { body?: string; sent_at?: string; direction?: string } }> };
      const loaded = (result.data ?? []).map((item) => ({ id: item.id, name: item.customer_name, phone: item.customer_phone, email: item.employee_email, label: item.employee_role, contactType: item.employee_role ? "team" as const : undefined, message: item.latest_message?.body ?? "", time: item.latest_message?.sent_at ? new Date(item.latest_message.sent_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "", unread: item.unread ?? 0, avatar: item.customer_name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase() }));
      setInboxConversations((current) => loaded.map((item) => {
        const previous = current.find((entry) => entry.phone === item.phone);
        return previous?.unread === 0 ? { ...item, unread: 0 } : item;
      }));
      setConversationCounts((current) => ({ ...current, unread: loaded.reduce((total, item) => total + (item.unread ?? 0), 0) }));
      if (!isMobile) setSelected((current) => {
        const normalizePhone = (value?: string) => (value ?? "").replace(/\D/g, "");
        const stillSelected = loaded.find((item) => normalizePhone(item.phone) === normalizePhone(current.phone));
        if (stillSelected) return current.contactType ? { ...stillSelected, ...current, name: current.name && current.name !== current.phone ? current.name : stillSelected.name } : stillSelected;
        if (current.phone) return current;
        return loaded[0] ?? current;
      });
    }).catch(() => undefined);
  }, [sessionEmployee, inboxRefreshKey, isMobile]);

  const filtered = useMemo(() => inboxConversations.filter((item) => {
    const matchesQuery = `${item.name} ${item.message}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = inboxFilter === "all" || (inboxFilter === "unread" ? Boolean(item.unread) : Boolean(item.unreplied));
    return matchesQuery && matchesFilter;
  }), [inboxConversations, inboxFilter, query]);

  useEffect(() => {
    const requestId = ++messagesRequestRef.current;
    if (!selected.phone || selected.name === "Belum ada percakapan") { setMessages([]); return; }
    fetch(`/api/crm-data?resource=messages&phone=${encodeURIComponent(selected.phone)}`, { headers: getSessionHeader() }).then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as { data?: Array<{ body: string; direction: "inbound" | "outbound"; sent_at: string; sender_name?: string | null }> };
      if (requestId === messagesRequestRef.current) setMessages(result.data ?? []);
    }).catch(() => undefined);
  }, [selected.phone, selected.name, inboxRefreshKey]);

  useEffect(() => {
    if (!selected.phone) return;
    const timer = window.setInterval(() => setInboxRefreshKey((key) => key + 1), 5000);
    return () => window.clearInterval(timer);
  }, [selected.phone]);

  useEffect(() => {
    const container = conversationScrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [selected.phone, messages.length]);

  async function sendMessage() {
    const text = draft.trim();
    if (!text && !attachment) return;
    const phone = selected.phone ?? "";
    const response = await fetch("/api/whatsapp/send-message", { method: "POST", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ phone, type: attachment?.type ?? "text", text, media_url: attachment?.url ?? null, file_name: attachment?.name ?? null }) });
    const responseBody = await response.text();
    let result: { error?: string; saved_message?: { body: string; direction: "inbound" | "outbound"; sent_at: string } } = {};
    if (responseBody.trim()) {
      try { result = JSON.parse(responseBody) as { error?: string; saved_message?: { body: string; direction: "inbound" | "outbound"; sent_at: string } }; } catch { result = { error: "Respons server tidak valid" }; }
    }
    if (!response.ok) { notify(`Pesan gagal dikirim: ${result.error ?? "Terjadi kesalahan"}`); return; }
    const savedMessage = result.saved_message ?? { body: text || attachment?.name || "Lampiran", direction: "outbound" as const, sent_at: new Date().toISOString(), sender_name: sessionEmployee?.name ?? null };
    messagesRequestRef.current += 1;
    setMessages((current) => [...current, savedMessage]);
    setSent((current) => [...current, text]);
    setDraft("");
    setAttachment(null);
    notify("Pesan WhatsApp berhasil dikirim");
    setInboxRefreshKey((key) => key + 1);
  }
  function notify(message: string) { setToast(message); setTimeout(() => setToast(""), 2200); }
  async function handleLogout() {
    sessionStorage.removeItem("central_management_session");
    localStorage.clear();
    document.cookie = "central_management_session=; Domain=.tunasbahasa.my.id; Path=/; Max-Age=0; SameSite=Lax; Secure";
    window.location.assign("https://www.tunasbahasa.my.id/login?next=" + encodeURIComponent(window.location.origin + "/"));
  }
  function chooseAttachment(type: "image" | "raw" | "video" | "audio") {
    setAttachmentType(type);
    setShowAttachmentMenu(false);
    fileInputRef.current?.click();
  }
  async function uploadAttachment(file: File) {
    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const response = await fetch("/api/cloudinary-upload", { method: "POST", body: formData });
      if (!response.ok) throw new Error("Upload gagal");
      const result = await response.json();
      setAttachment({ url: result.secure_url, name: file.name, type: attachmentType === "raw" ? "document" : attachmentType });
      notify(`${file.name} siap dikirim`);
    } catch {
      notify("Upload file gagal. Periksa konfigurasi Cloudinary.");
    } finally {
      setIsUploading(false);
    }
  }
  useEffect(() => {
    const sessionParam = new URLSearchParams(window.location.search).get("session");
    let session: { id: string; name: string; email: string; role: string } | null = null;
    if (sessionParam) {
      try { session = JSON.parse(atob(sessionParam)); } catch { session = null; }
      if (session) {
        const serializedSession = JSON.stringify(session);
        window.sessionStorage.setItem("central_management_session", serializedSession);
        document.cookie = `central_management_session=${encodeURIComponent(serializedSession)}; Max-Age=2592000; Path=/; SameSite=Lax; Secure`;
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
    if (!session) {
      const stored = window.sessionStorage.getItem("central_management_session");
      if (stored) {
        try {
          session = JSON.parse(stored);
          document.cookie = `central_management_session=${encodeURIComponent(stored)}; Max-Age=2592000; Path=/; SameSite=Lax; Secure`;
        } catch { window.sessionStorage.removeItem("central_management_session"); }
      }
    }
    if (!session) {
      const cookie = document.cookie.split("; ").find((item) => item.startsWith("central_management_session="));
      if (cookie) {
        try { session = JSON.parse(decodeURIComponent(cookie.split("=").slice(1).join("="))); } catch { session = null; }
      }
    }
    const timer = window.setTimeout(async () => {
      setSessionEmployee(session);
      if (session?.id) {
        try {
          const response = await fetch("/api/crm-data?resource=access", { headers: getSessionHeader() });
          const result = await response.json() as { data?: Array<{ employee_id: string; access_enabled: boolean }> };
          const accessRow = result.data?.find((item) => item.employee_id === session.id);
          setAccessAllowed(response.ok && accessRow?.access_enabled === true);
        } catch {
          setAccessAllowed(false);
        }
      } else {
        setAccessAllowed(false);
      }
      setAuthLoading(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (authLoading || sessionEmployee) return;
    const loginUrl = "https://www.tunasbahasa.my.id/login?next=" + encodeURIComponent(window.location.origin + "/");
    window.location.replace(loginUrl);
  }, [authLoading, sessionEmployee]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(""), 2200); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    function closeAttachmentMenu(event: MouseEvent) {
      if (attachmentRef.current && !attachmentRef.current.contains(event.target as Node)) setShowAttachmentMenu(false);
    }
    document.addEventListener("mousedown", closeAttachmentMenu);
    return () => document.removeEventListener("mousedown", closeAttachmentMenu);
  }, []);

  if (authLoading || (sessionEmployee && accessAllowed === null)) return <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] text-sm text-slate-500">Memeriksa akses WA CRM...</main>;
  if (!sessionEmployee) return <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] text-sm text-slate-500">Mengalihkan ke login utama...</main>;
  if (!accessAllowed) return <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] p-4"><div className="w-full max-w-md rounded-2xl border border-[#e8edf4] bg-white p-6 text-center shadow-xl"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-xl">!</div><h1 className="mt-4 text-lg font-bold text-[#19233b]">Akses WA CRM belum diizinkan</h1><p className="mt-2 text-sm text-slate-500">Akun Anda sudah terverifikasi, tetapi belum mendapatkan izin untuk menggunakan aplikasi WA CRM.</p><button onClick={handleLogout} className="mt-5 rounded-lg bg-[#17284c] px-4 py-2 text-xs font-bold text-white">Kembali ke login</button></div></main>;

  return <main className="flex h-screen min-h-[680px] overflow-hidden bg-[#f7f9fc]">
    <aside className={`${mobileNav ? "flex" : "hidden"} ${sidebarCollapsed ? "md:w-[76px]" : "md:w-[248px]"} absolute inset-y-0 left-0 z-30 w-[248px] flex-col bg-[#17284c] text-white shadow-2xl transition-[width] duration-200 md:relative md:flex`}>
      <div className={`relative flex h-[72px] items-center border-b border-white/10 ${sidebarCollapsed ? "justify-center px-2" : "gap-3 px-5"}`}><button onClick={() => sidebarCollapsed && setSidebarCollapsed(false)} className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5 ${sidebarCollapsed ? "cursor-pointer transition-transform hover:scale-105" : "cursor-default"}`} aria-label={sidebarCollapsed ? "Tampilkan navbar" : undefined}><img src="/logo-tunas-bahasa.png" alt="Logo Tunas Bahasa" className="h-full w-full object-contain" /></button>{!sidebarCollapsed && <div><p className="text-[17px] font-bold tracking-tight">Tunas<span className="text-[#54e7a0]">CRM</span></p><p className="text-[10px] text-slate-300">WhatsApp workspace</p></div>}<button onClick={() => setMobileNav(false)} className="ml-auto md:hidden"><X size={18}/></button>{!sidebarCollapsed && <button onClick={() => setSidebarCollapsed(true)} className="ml-auto hidden rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/10 md:block" aria-label="Sembunyikan menu"><PanelLeftClose size={17}/></button>}</div>
      <nav className={`scrollbar-thin flex-1 space-y-1 overflow-y-auto py-5 ${sidebarCollapsed ? "px-2" : "px-3"}`}>{navItems.map(({ label, icon: Icon }) => <button key={label} title={sidebarCollapsed ? label : undefined} onClick={() => { setActiveNav(label); setMobileNav(false); notify(`${label} dipilih`); }} className={`flex w-full items-center gap-3 rounded-lg py-3 text-left text-[13px] ${sidebarCollapsed ? "justify-center px-2" : "px-3"} ${activeNav === label ? "bg-[#294474] font-semibold text-white" : "text-slate-300 hover:bg-white/10"}`}><Icon size={17} strokeWidth={1.8}/>{!sidebarCollapsed && <span>{label}</span>}{!sidebarCollapsed && label === "Inbox" && conversationCounts.unread > 0 && <span className="ml-auto flex min-w-6 items-center justify-center rounded-full border border-[#86e0bb] bg-[#d9f8e9] px-2 py-0.5 text-[10px] font-bold leading-none text-[#087f73]">{conversationCounts.unread}</span>}</button>)}</nav>
      <div className={`flex items-center gap-3 border-t border-white/10 py-4 ${sidebarCollapsed ? "justify-center px-3" : "px-5"}`}><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#d8b4fe] text-xs font-bold text-[#48266d]">{sessionEmployee.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</div>{!sidebarCollapsed && <><div className="min-w-0"><p className="truncate text-xs font-semibold">{sessionEmployee.name}</p><p className="text-[10px] text-slate-400">{sessionEmployee.role}</p></div><button onClick={handleLogout} className="ml-auto rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white" aria-label="Logout" title="Logout"><LogOut size={16}/></button></>}</div>
    </aside>
    {mobileNav && <button aria-label="Tutup navigasi" className="absolute inset-0 z-20 bg-slate-950/30 md:hidden" onClick={() => setMobileNav(false)}/>} 
    <section className="flex min-w-0 flex-1 flex-col">
      {activeNav === "Contacts" ? <ContactsPage onSelect={(contact) => { setSelected((current) => ({ ...current, ...contact })); setActiveNav("Inbox"); notify(`${contact.name} dipilih`); }} /> : activeNav === "Pengaturan" ? <SettingsPage notify={notify}/> : activeNav === "Lead Baru" ? <LeadsPage onSelect={(contact) => { setSelected((current) => ({ ...current, ...contact })); setActiveNav("Inbox"); notify(`${contact.name} dipilih`); }} notify={notify}/> : activeNav === "Templates" ? <TemplatesPage notify={notify} /> : activeNav === "Team" ? <TeamPage onOpenChat={(member) => { const phone = member.phone.replace(/\D/g, ""); const match = inboxConversations.find((item) => item.phone?.replace(/\D/g, "") === phone); setSelected({ ...(match ?? { message: "", time: "" }), name: member.name, phone: member.phone, email: member.email, label: member.role, contactType: "team", avatar: member.initials, online: member.status === "Aktif" }); setActiveNav("Inbox"); notify(`${member.name} dipilih`); }} /> : <div className="flex min-h-0 flex-1">
        <section className={`${isMobile && mobileConversationOpen ? "hidden" : "flex"} min-h-0 w-full min-w-0 flex-col border-r border-[#e8edf4] bg-[#f7faf9] lg:w-[285px] lg:flex`}><div className="border-b border-[#dcebe5] bg-white px-4 pb-3 pt-4"><div className="mb-3 flex items-center gap-2"><button onClick={() => setMobileNav(true)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f0f7f4] text-slate-500 transition hover:bg-[#e2f2eb] md:hidden" aria-label="Buka navigasi"><Menu size={19}/></button><div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#159465]">Inbox</p><h1 className="mt-0.5 text-base font-bold text-[#19233b]">Pesan masuk</h1></div><span className="rounded-full bg-[#e8f7ef] px-2 py-1 text-[10px] font-bold text-[#168e5d]">{conversationCounts.all} chat</span></div><div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari pesan atau kontak..." className="h-10 w-full rounded-xl border border-[#d8e9e2] bg-[#f8fcfa] pl-8 pr-2 text-xs outline-none transition focus:border-[#35c889] focus:bg-white focus:ring-4 focus:ring-[#dff8e9]"/></div><button onClick={() => setShowNewConversation(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#17aa70] text-white shadow-[0_5px_12px_rgba(23,170,112,0.2)] transition hover:bg-[#128c5d]" aria-label="Mulai pesan baru"><MessageCircle size={18}/></button></div></div><div className="flex shrink-0 gap-1 border-b border-[#dcebe5] bg-white px-3 pt-1"><InboxFilterButton active={inboxFilter === "all"} onClick={() => setInboxFilter("all")}>All {conversationCounts.all > 0 && <span className="ml-1">{conversationCounts.all}</span>}</InboxFilterButton><InboxFilterButton active={inboxFilter === "unread"} onClick={() => setInboxFilter("unread")}>Unread {conversationCounts.unread > 0 && <span className="ml-1">{conversationCounts.unread}</span>}</InboxFilterButton><InboxFilterButton active={inboxFilter === "unreplied"} onClick={() => setInboxFilter("unreplied")}>Unreplied {conversationCounts.unreplied > 0 && <span className="ml-1">{conversationCounts.unreplied}</span>}</InboxFilterButton></div><div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">{filtered.map((item) => <button key={item.name} onClick={() => { setSelected(item); setMobileConversationOpen(true); setInboxConversations((current) => current.map((entry) => entry.phone === item.phone ? { ...entry, unread: 0 } : entry)); setConversationCounts((current) => ({ ...current, unread: Math.max(0, current.unread - (item.unread ?? 0)) })); if (item.id) void fetch("/api/crm-data", { method: "PATCH", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ conversationId: item.id, markRead: true }) }); }} className={`flex w-full gap-3 border-b border-[#e4eee9] px-4 py-4 text-left transition hover:bg-[#f0faf5] ${selected.name === item.name ? "bg-[#e7f7ef]" : "bg-transparent"}`}><Avatar initials={item.avatar} online={item.online}/><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="truncate text-[13px] font-bold text-[#26334d]">{item.name}</p><span className="shrink-0 text-[10px] text-slate-400">{item.time}</span></div><div className="mt-1 flex items-center justify-between gap-2"><p className="truncate text-xs text-slate-500">{item.message}</p>{(item.unread ?? 0) > 0 && <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1dbb78] px-1 text-[9px] font-bold text-white">{item.unread}</span>}</div></div></button>)}</div></section>
        <section className={`${isMobile && !mobileConversationOpen ? "hidden" : "flex"} relative min-w-0 flex-1 flex-col bg-[#f5f3ee]`}><div className="flex h-[64px] shrink-0 items-center gap-3 border-b border-[#e4e5e0] bg-white px-4"><button onClick={() => isMobile ? setMobileConversationOpen(false) : setShowContactDetails(true)} className="flex min-w-0 cursor-pointer items-center gap-3 text-left xl:pointer-events-none">{isMobile && <span className="mr-1 text-lg">‹</span>}<Avatar initials={selected.avatar} online={selected.online}/><div className="min-w-0"><p className="truncate text-sm font-bold">{selected.name}</p><p className="text-[10px] text-[#1aa96d]">● Online</p></div></button><div className="ml-auto flex items-center gap-1 text-slate-500"><button className="rounded-lg p-2 hover:bg-slate-100"><Star size={17}/></button><div className="relative"><button onClick={() => setShowMenu((value) => !value)} className="rounded-lg p-2 hover:bg-slate-100"><MoreVertical size={17}/></button>{showMenu && <div className="absolute right-0 top-10 z-10 w-40 rounded-xl border border-[#e8edf4] bg-white p-1.5 text-[11px] shadow-xl"><button onClick={() => { notify("Percakapan diarsipkan"); setShowMenu(false); }} className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50">Arsipkan percakapan</button><button onClick={() => { notify("Percakapan ditandai belum dibaca"); setShowMenu(false); }} className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50">Tandai belum dibaca</button></div>}</div></div></div><div ref={conversationScrollRef} className="scrollbar-thin flex-1 overflow-y-auto bg-[#e8f1ee] bg-[radial-gradient(#b9d3cb_1px,transparent_1px)] [background-size:18px_18px] px-4 py-6 md:px-8"><div className="mx-auto flex max-w-[720px] flex-col gap-3"><div className="self-center rounded-full border border-[#c4ddd5] bg-[#f8fcfa] px-3 py-1 text-[10px] font-semibold text-[#4f746b] shadow-sm">Hari ini</div>{messages.length === 0 ? <div className="self-center rounded-full border border-[#c4ddd5] bg-[#f8fcfa] px-3 py-1 text-[10px] font-semibold text-[#4f746b] shadow-sm">Belum ada pesan tersimpan</div> : messages.map((message, index) => <Bubble key={`${message.sent_at}-${index}`} incoming={message.direction === "inbound"} text={message.body} mediaUrl={message.media_url} messageType={message.message_type} time={new Date(message.sent_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} senderName={message.direction === "outbound" ? message.sender_name ?? sessionEmployee?.name : selected.name} showSender={message.direction === "outbound" && (index === messages.length - 1 || messages[index + 1]?.direction !== "outbound" || messages[index + 1]?.sender_name !== message.sender_name || new Date(messages[index + 1]?.sent_at ?? 0).toISOString().slice(0, 16) !== new Date(message.sent_at).toISOString().slice(0, 16))}/>)}</div></div><div className="bg-[#e8f1ee] px-3 pb-4 pt-2"><div className="mx-auto flex max-w-[720px] items-end gap-2 rounded-2xl border border-[#c7ddd7] bg-[#f8fcfa] p-2 shadow-[0_8px_24px_rgba(36,91,83,0.1)]"><div className="relative"><button onClick={() => setShowEmoji((value) => !value)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Smile size={18}/></button>{showEmoji && <div className="absolute bottom-12 left-0 z-10 grid w-44 grid-cols-6 gap-1 rounded-xl border border-[#e8edf4] bg-white p-2 text-lg shadow-xl">{["😊", "👍", "✅", "🎉", "🙏", "👋", "❤️", "🔥", "🚀", "📦", "💬", "✨"].map((emoji) => <button key={emoji} onClick={() => { setDraft((value) => value + emoji); setShowEmoji(false); }} className="rounded p-1 hover:bg-slate-100">{emoji}</button>)}</div>}</div><div ref={attachmentRef} className="relative"><input ref={fileInputRef} type="file" className="hidden" accept={attachmentType === "image" ? "image/*" : attachmentType === "video" ? "video/*" : attachmentType === "audio" ? "audio/*" : ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAttachment(file); event.currentTarget.value = ""; }}/><button onClick={() => setShowAttachmentMenu((value) => !value)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Paperclip size={18}/></button>{showAttachmentMenu && <div className="absolute bottom-12 left-0 z-10 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-2 rounded-xl border border-[#e8edf4] bg-white px-2 py-2 text-[10px] text-slate-500 shadow-xl sm:flex-nowrap sm:justify-start sm:gap-3 sm:px-3"><button onClick={() => chooseAttachment("image")} className="flex items-center gap-1 hover:text-slate-700"><ImageIcon size={12}/> Gambar</button><button onClick={() => chooseAttachment("raw")} className="flex items-center gap-1 hover:text-slate-700"><FileText size={12}/> Dokumen</button><button onClick={() => chooseAttachment("video")} className="flex items-center gap-1 hover:text-slate-700"><span aria-hidden="true">▶</span> Video</button><button onClick={() => chooseAttachment("audio")} className="flex items-center gap-1 hover:text-slate-700"><span aria-hidden="true">♪</span> Audio</button><div className="h-4 w-px bg-[#e8edf4]"/><div className="relative"><button onClick={() => setShowQuickReplies((value) => !value)} className="flex items-center gap-1 whitespace-nowrap font-semibold text-[#168e5d] hover:text-[#0f7049]"><MessageCircle size={12}/> Balasan cepat</button>{showQuickReplies && <div className="absolute bottom-8 left-0 z-20 w-64 rounded-xl border border-[#e8edf4] bg-white p-1.5 shadow-xl">{quickReplyTemplates.map((template) => <button key={template.name} onClick={() => { setDraft(template.body); setShowQuickReplies(false); setShowAttachmentMenu(false); }} className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-[#f1fbf5]"><span className="block text-[11px] font-semibold text-slate-700">{template.name}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{template.body}</span></button>)}</div>}</div></div>}</div>{attachment && <div className="absolute bottom-12 left-0 right-0 z-10 mx-2 flex items-center justify-between rounded-lg border border-[#c7ddd7] bg-[#f8fcfa] px-2 py-1 text-[10px] text-[#48716a]"><span className="max-w-[260px] truncate">{attachment.name}</span><button onClick={() => setAttachment(null)} className="px-1 font-bold text-[#087f73]" aria-label="Hapus lampiran">×</button></div>}<textarea ref={draftRef} value={draft} onChange={(event) => { setDraft(event.target.value); const textarea = event.currentTarget; textarea.style.height = "auto"; textarea.style.height = `${Math.min(textarea.scrollHeight, 240)}px`; }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} rows={1} placeholder="Ketik pesan..." className="min-h-9 max-h-[240px] flex-1 resize-none overflow-y-auto border-0 bg-transparent px-1 py-2 text-xs leading-5 outline-none"/><button onClick={sendMessage} className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#19aa70] text-white hover:bg-[#128c5d]"><Send size={16}/></button></div></div></section>
                {showContactDetails && <><button aria-label="Tutup detail kontak" className="fixed inset-0 z-40 bg-slate-950/30 xl:hidden" onClick={() => setShowContactDetails(false)}/><aside className="fixed inset-y-0 right-0 z-50 w-[min(88vw,320px)] overflow-y-auto border-l border-[#e8edf4] bg-white shadow-2xl xl:hidden"><div className="flex items-center justify-between border-b border-[#edf0f5] px-4 py-4"><p className="text-sm font-bold text-[#26334d]">Detail kontak</p><button onClick={() => setShowContactDetails(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="Tutup detail kontak"><X size={17}/></button></div><ContactPanel contact={selected} note={note} setNote={setNote} notify={notify}/></aside></>}
        <aside className="hidden w-[285px] shrink-0 overflow-y-auto border-l border-[#e8edf4] bg-white xl:block"><div className="flex border-b border-[#edf0f5] px-4">{["Contact", "Orders", "Notes"].map((tab) => <button key={tab} onClick={() => setActiveTab(tab)} className={`mr-5 py-4 text-[11px] ${activeTab === tab ? "border-b-2 border-[#19a96e] font-bold text-[#138f5d]" : "text-slate-400"}`}>{tab}</button>)}</div>{activeTab === "Contact" ? <ContactPanel contact={selected} note={note} setNote={setNote} notify={notify}/> : <div className="p-5 text-center text-xs text-slate-400">Panel {activeTab} siap dihubungkan ke data CRM.</div>}</aside>
      </div>}
    </section>
    {toast && <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#17284c] px-4 py-2.5 text-xs font-semibold text-white shadow-xl animate-fade-in">{toast}</div>}
    {showNewConversation && <NewConversationModal onClose={() => setShowNewConversation(false)} onCreate={(name) => { setShowNewConversation(false); notify(`Percakapan untuk ${name} dibuat di mock CRM`); }}/>} 
  </main>;
}

function InboxFilterButton({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) { return <button onClick={onClick} className={`py-3 text-[11px] ${active ? "border-b-2 border-[#19a96e] font-bold text-[#129762]" : "text-slate-400 hover:text-slate-600"}`}>{children}</button>; }
function formatLocation(city: string, country: string) {
  if (!city || city === "-") return "-";
  const normalizedCity = city.trim().toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  const displayCity = normalizedCity.replace(/^Kota\s+/i, "");
  const displayCountry = country.trim() || "Indonesia";
  return `${displayCity}, ${displayCountry}`;
}

function Avatar({ initials, online }: { initials: string; online?: boolean }) { return <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f3bd91] to-[#cd7a68] text-[10px] font-bold text-white">{initials}<span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#23b879]" style={{ display: online ? "block" : "none" }}/></div>; }
function MessageMeta({ time, incoming, compact }: { time: string; incoming?: boolean; compact?: boolean }) { return <div className={`${compact ? "shrink-0 translate-y-0.5" : "mt-1.5"} flex items-center gap-1 text-[9px] ${incoming ? "justify-end text-[#71838b]" : "justify-start text-[#d6f4ee]"}`}>{time}{!incoming && <CheckCheck size={13} className="text-[#d6f4ee]"/>}</div>; }
function Bubble({ incoming, text, mediaUrl, messageType, time, ai, senderName, showSender }: { incoming?: boolean; text: string; mediaUrl?: string | null; messageType?: string; time: string; ai?: boolean; senderName?: string; showSender?: boolean }) { const sender = incoming ? (senderName || "Customer") : ai ? "AI Assistant" : (senderName || "You"); const initials = sender.split(" ").filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase(); return <div className={`group relative max-w-[360px] rounded-[20px] px-4 py-2.5 text-[13px] leading-5 ${incoming ? "self-start rounded-tl-md bg-[#f7faf9] text-[#20333a] shadow-[0_3px_12px_rgba(29,74,71,0.06)]" : "self-end rounded-tr-md bg-[#087f73] text-white shadow-[0_3px_12px_rgba(8,127,115,0.18)]"}`}>{showSender && <div className="absolute -bottom-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#d8b4fe] text-[7px] font-bold text-[#48266d] shadow-sm" title={sender}>{initials}</div>} {ai && <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-[#8f4be7]"><Zap size={11}/> AI Reply (Auto)</p>}<div className="flex items-end gap-2"><>{!incoming && <MessageMeta time={time} incoming={incoming} compact/>}</>{mediaUrl && messageType === "image" && <img src={mediaUrl} alt={text || "Gambar WhatsApp"} className="mb-1 max-h-64 max-w-full rounded-lg object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }}/>} {mediaUrl && messageType !== "image" && <a href={mediaUrl} target="_blank" rel="noreferrer" className="mb-1 block truncate underline">{text || "Buka lampiran"}</a>}<p className="min-w-0 whitespace-pre-wrap break-words">{text}</p>{incoming && <MessageMeta time={time} incoming={incoming} compact/>}</div></div>; }
function ContactPanel({ contact, note, setNote, notify }: { contact: Conversation; note: string; setNote: (value: string) => void; notify: (message: string) => void }) {
  const isTeam = contact.contactType === "team";
  const relationships = contact.relationships ?? ["Tunas Bahasa"];
  return <div className="p-4">
    <div className="flex flex-col items-center border-b border-[#edf0f5] pb-5 pt-3">
      <Avatar initials={contact.avatar} online={contact.online}/>
      <span className={`mt-3 rounded-full px-2 py-1 text-[10px] font-semibold ${isTeam ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"}`}>{isTeam ? "Tim" : "Customer"}</span>
      <h3 className="mt-2 text-sm font-bold">{contact.name}</h3>
      <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500"><Phone size={12}/> {contact.phone || "-"}</p>
    </div>
    <InfoRow label="Email" value={contact.email || "-"}/>
    <InfoRow label="Lokasi" value={formatLocation(contact.city || "-", contact.country || "Indonesia")}/>
    {isTeam ? <InfoRow label="Jabatan" value={contact.label || "Team member"}/> : <>
      <InfoRow label="First Contact Company" value={contact.company || "-"}/>
      <div className="mt-4"><p className="mb-2 text-[11px] font-semibold">Customer Relationship</p><div className="flex flex-wrap gap-2">{relationships.map((relationship) => <TagPill key={relationship} text={relationship} color="green"/>)}</div></div>
    </>}
    <div className="mt-5 border-t border-[#edf0f5] pt-4"><p className="mb-2 text-[11px] font-semibold">Notes</p><textarea value={note} onChange={(event) => setNote(event.target.value)} onBlur={() => note && notify("Catatan tersimpan")} placeholder="Tambahkan catatan..." rows={2} className="w-full resize-none rounded-lg border border-[#e5eaf0] p-2 text-[11px] outline-none focus:border-[#36c98a]"/></div>
  </div>;
}
function InfoRow({ label, value }: { label: string; value: string }) { return <div className="mt-4 flex items-start justify-between gap-3 text-[11px]"><span className="text-slate-400">{label}</span><span className="max-w-[170px] text-right font-medium text-slate-600">{value}</span></div>; }
function TagPill({ text, color }: { text: string; color: "blue" | "green" | "pink" }) { const styles = { blue: "bg-blue-50 text-blue-600", green: "bg-emerald-50 text-emerald-600", pink: "bg-pink-50 text-pink-600" }; return <span className={`rounded px-2 py-1 text-[10px] font-medium ${styles[color]}`}>{text}</span>; }
function TemplatesPage({ notify }: { notify: (message: string) => void }) {
  type Template = { id: string; name: string; category: string; body: string };
  const [templates, setTemplates] = useState<Template[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function loadTemplates() {
      const response = await fetch("/api/templates", { headers: getSessionHeader() });
      const result = await response.json() as { data?: Template[]; error?: string };
      const data = result.data;
      const error = response.ok ? null : { message: result.error ?? "Template gagal dimuat" };
      if (cancelled) return;
      if (error) setLoadError(error.message);
      else setTemplates(data ?? []);
      setIsLoading(false);
    }
    loadTemplates();
    return () => { cancelled = true; };
  }, []);
  async function saveTemplate() {
    const templateName = name.trim();
    const templateBody = body.trim();
    if (!templateName || !templateBody || isSaving) return;
    setIsSaving(true);
    const response = await fetch("/api/templates", { method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ id: editingId, name: templateName, body: templateBody }) });
    const result = await response.json() as { data?: Template; error?: string };
    const data = result.data;
    const error = response.ok ? null : { message: result.error ?? "Template gagal disimpan" };
    if (error) notify(`Template gagal disimpan: ${error.message}`);
    else if (data) { setTemplates((current) => editingId ? current.map((template) => template.id === editingId ? data : template) : [data, ...current]); setName(""); setBody(""); setEditingId(null); setShowForm(false); notify(editingId ? "Template berhasil diperbarui" : "Template pesan berhasil dibuat"); }
    setIsSaving(false);
  }
  return <section className="flex min-h-0 flex-1 flex-col bg-[#f7f9fc]"><div className="flex items-center justify-between border-b border-[#e8edf4] bg-white px-6 py-5"><div><p className="text-[11px] font-semibold text-[#159465]">Workspace</p><h1 className="mt-1 text-xl font-bold text-[#19233b]">Template pesan cepat</h1><p className="mt-1 text-xs text-slate-500">Simpan balasan yang sering digunakan oleh tim.</p></div><button onClick={() => setShowForm(true)} className="rounded-lg bg-[#18aa70] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#128c5d]">+ Buat template</button></div><div className="flex-1 overflow-y-auto p-6">{isLoading ? <p className="py-12 text-center text-sm text-slate-400">Memuat template...</p> : loadError ? <p className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">Data template tidak dapat dimuat: {loadError}</p> : templates.length === 0 ? <p className="py-12 text-center text-sm text-slate-400">Belum ada template tersimpan.</p> : <div className="grid gap-4 lg:grid-cols-2">{templates.map((template) => <article key={template.name} className="rounded-xl border border-[#e8edf4] bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-bold text-[#26334d]">{template.name}</h2></div><div className="flex gap-2"><button onClick={() => { setEditingId(template.id); setName(template.name); setBody(template.body); setShowForm(true); }} className="rounded-lg border border-[#dfe6ed] px-3 py-1.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-50">Edit</button><button onClick={async () => { if (!window.confirm(`Hapus template \"${template.name}\"?`)) return; const response = await fetch(`/api/templates?id=${encodeURIComponent(template.id)}`, { method: "DELETE", headers: getSessionHeader() }); if (response.ok) { setTemplates((current) => current.filter((item) => item.id !== template.id)); notify("Template dihapus"); } else { const result = await response.json() as { error?: string }; notify(`Template gagal dihapus: ${result.error ?? "Terjadi kesalahan"}`); } }} className="rounded-lg border border-red-100 px-3 py-1.5 text-[10px] font-semibold text-red-500 hover:bg-red-50">Hapus</button><button onClick={() => { navigator.clipboard?.writeText(template.body); notify("Template disalin"); }} className="rounded-lg border border-[#dfe6ed] px-3 py-1.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-50">Salin</button></div></div><p className="mt-4 rounded-lg bg-[#f7f9fc] p-3 text-xs leading-5 text-slate-600">{template.body}</p></article>)}</div>}</div>{showForm && <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#10203d]/35 p-4"><div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="flex items-start justify-between"><h2 className="text-base font-bold text-[#19233b]">{editingId ? "Edit template" : "Buat template baru"}</h2><button onClick={() => { setShowForm(false); setEditingId(null); setName(""); setBody(""); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={17}/></button></div><label className="mt-5 block text-xs font-semibold text-slate-600">Nama template<input value={name} onChange={(event) => setName(event.target.value)} className="mt-2 h-10 w-full rounded-lg border border-[#e5eaf0] px-3 text-sm outline-none focus:border-[#36c98a]" placeholder="Contoh: Follow up lead"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Isi pesan<textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} className="mt-2 w-full resize-none rounded-lg border border-[#e5eaf0] p-3 text-sm outline-none focus:border-[#36c98a]" placeholder="Tulis pesan cepat..."/></label><div className="mt-5 flex justify-end gap-2"><button onClick={() => setShowForm(false)} className="rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-100">Batal</button><button onClick={saveTemplate} disabled={!name.trim() || !body.trim() || isSaving} className="rounded-lg bg-[#18aa70] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{isSaving ? "Menyimpan..." : "Simpan template"}</button></div></div></div>}</section>;
}

function TeamPage({ onOpenChat }: { onOpenChat: (member: TeamMember) => void }) {
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Semua status");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [access, setAccess] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function loadTeamMembers() {
      const response = await fetch("/api/crm-data?resource=team", { headers: getSessionHeader() });
            const result = await response.json() as { data?: Array<{ id: string; nama_lengkap: string | null; role: string | null; email: string | null; no_wa: string | null; no_tlp: string | null; is_active: boolean }>; access?: Array<{ employee_id: string; access_enabled: boolean }>; error?: string };
            const data = result.data;
            const accessRows = result.access;
            const error = response.ok ? null : { message: result.error ?? "Data employee tidak dapat dimuat" };
      if (cancelled) return;
      if (error) {
        setLoadError(error.message);
        setIsLoading(false);
        return;
      }
      const accessByEmployee = Object.fromEntries((accessRows ?? []).map((row) => [row.employee_id, row.access_enabled]));
      const members = (data ?? []).map((row, index): TeamMember => {
        const name = row.nama_lengkap ?? "Tanpa nama";
        const initials = name.split(" ").filter(Boolean).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase();
        const colors = ["bg-[#d8b4fe] text-[#48266d]", "bg-[#bdebd7] text-[#176c4d]", "bg-[#ffd7a8] text-[#8b541c]", "bg-[#c7d9f8] text-[#31548a]"];
        return { id: row.id, name, role: row.role ?? "staff", department: "Sistem utama", email: row.email ?? "-", phone: row.no_wa ?? row.no_tlp ?? "-", status: row.is_active ? "Aktif" : "Offline", initials: initials || `U${index + 1}`, color: colors[index % colors.length] };
      });
      setTeamMembers(members);
      setAccess(Object.fromEntries(members.map((member) => [member.id, Boolean(accessByEmployee[member.id])] )));
      setIsLoading(false);
    }
    loadTeamMembers();
    return () => { cancelled = true; };
  }, []);

  async function toggleAccess(id: string) {
    const nextAccess = !access[id];
    setAccess((current) => ({ ...current, [id]: nextAccess }));
    const response = await fetch("/api/crm-data", { method: "PATCH", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ employeeId: id, accessEnabled: nextAccess }) });
    const result = await response.json() as { error?: string };
    const error = response.ok ? null : { message: result.error ?? "Akses employee gagal diperbarui" };
    if (error) {
      setAccess((current) => ({ ...current, [id]: !nextAccess }));
      setLoadError(error.message);
      return;
    }
    setTeamMembers((current) => current.map((member) => member.id === id ? { ...member, status: nextAccess ? "Aktif" : "Offline" } : member));
  }

  const matches = teamMembers.filter((member) => {
    const matchesQuery = `${member.name} ${member.role} ${member.department} ${member.email}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (status === "Semua status" || member.status === status);
  });

  return <section className="flex min-h-0 flex-1 flex-col bg-[#f7f9fc]">
    <div className="flex items-center justify-between border-b border-[#e8edf4] bg-white px-6 py-5"><div><p className="text-[11px] font-semibold text-[#159465]">Workspace</p><h1 className="mt-1 text-xl font-bold text-[#19233b]">Team</h1><p className="mt-1 text-xs text-slate-500">Data employee dari sistem utama yang memiliki akses ke WA CRM.</p></div><span className="rounded-full bg-[#e1f8ed] px-3 py-1.5 text-[10px] font-bold text-[#138f5d]">{teamMembers.length} employee</span></div>
    <div className="flex-1 overflow-y-auto p-6">
      {isLoading ? <p className="py-12 text-center text-sm text-slate-400">Memuat data employee dari sistem utama...</p> : loadError ? <p className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">Data employee tidak dapat dimuat: {loadError}</p> : <>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><div className="relative max-w-xl flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, jabatan, atau email..." className="h-11 w-full rounded-xl border border-[#e5eaf0] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#36c98a] focus:ring-4 focus:ring-[#dff8e9]"/></div><select value={status} onChange={(event) => setStatus(event.target.value)} className="h-11 rounded-xl border border-[#e5eaf0] bg-white px-3 text-xs text-slate-600 outline-none focus:border-[#36c98a]"><option>Semua status</option><option>Aktif</option><option>Offline</option></select></div>
        <div className="mt-5 overflow-hidden rounded-xl border border-[#e8edf4] bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="border-b border-[#edf0f5] bg-[#fbfcfe] text-[10px] font-bold text-slate-400"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Jabatan</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Kontak</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Akses WA CRM</th></tr></thead><tbody className="divide-y divide-[#f0f2f6]">{matches.map((member) => <tr key={member.id} className="transition hover:bg-[#f7fcf9]"><td className="px-4 py-3"><div className="flex items-center gap-3"><div className={`flex h-9 w-9 items-center justify-center rounded-full text-[10px] font-bold ${member.color}`}>{member.initials}</div><div><p className="text-xs font-bold text-[#26334d]">{member.name}</p><p className="mt-0.5 text-[10px] text-slate-400">{member.email}</p></div></div></td><td className="px-4 py-3 text-xs text-slate-600">{member.role}</td><td className="px-4 py-3 text-xs text-slate-600">{member.department}</td><td className="px-4 py-3 text-[11px] text-slate-500"><button type="button" onClick={() => onOpenChat(member)} className="text-left text-[#168e5d] underline decoration-transparent underline-offset-2 transition hover:decoration-current" title="Buka pesan Inbox">{member.phone}</button></td><td className="px-4 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold ${member.status === "Aktif" ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}><span className={`h-1.5 w-1.5 rounded-full ${member.status === "Aktif" ? "bg-emerald-500" : "bg-slate-400"}`}/>{member.status}</span></td><td className="px-4 py-3"><button type="button" role="switch" aria-checked={Boolean(access[member.id])} aria-label={`${Boolean(access[member.id]) ? "Cabut" : "Berikan"} akses WA CRM untuk ${member.name}`} onClick={() => toggleAccess(member.id)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${access[member.id] ? "bg-[#19aa70]" : "bg-slate-300"}`}><span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${access[member.id] ? "translate-x-6" : "translate-x-1"}`}/></button><span className={`ml-2 text-[10px] font-semibold ${access[member.id] ? "text-[#138f5d]" : "text-slate-400"}`}>{access[member.id] ? "Diizinkan" : "Diblokir"}</span></td></tr>)}</tbody></table></div>{matches.length === 0 && <p className="py-12 text-center text-sm text-slate-400">Employee tidak ditemukan.</p>}</div>
      </>}
    </div>
  </section>;
}
function ContactsPage({ onSelect }: { onSelect: (contact: Conversation) => void }) {
  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; phone: string; city: string; country: string; company: string; relationship: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadContacts() {
      const response = await fetch("/api/crm-data?resource=contacts", { headers: getSessionHeader() });
            const result = await response.json() as { data?: Array<{ id: string; name: string | null; phone: string | null; city: string | null; country: string | null; first_contact_company: string | null; relationships: string[] | null; created_at: string | null }>; error?: string };
            const data = result.data;
            const queryError: { message: string } | null = response.ok ? null : { message: result.error ?? "Data kontak tidak dapat dimuat" };
      if (cancelled) return;
      if (queryError) setError(queryError.message);
      else setContacts((data ?? []).map((row) => ({ id: row.id, name: row.name ?? "Tanpa nama", phone: row.phone ?? "-", city: row.city ?? "-", country: row.country ?? "Indonesia", company: row.first_contact_company ?? "-", relationship: Array.isArray(row.relationships) && row.relationships.length > 0 ? row.relationships.join(", ") : "-",  createdAt: row.created_at ?? "" })));
      setLoading(false);
    }
    loadContacts();
    return () => { cancelled = true; };
  }, []);

  const matches = contacts.filter((item) => `${item.name} ${item.phone} ${item.city} ${item.company}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="flex min-h-0 flex-1 flex-col bg-[#f7f9fc]"><div className="border-b border-[#e8edf4] bg-white px-6 py-5"><p className="text-[11px] font-semibold text-[#159465]">Directory</p><h1 className="mt-1 text-xl font-bold text-[#19233b]">Semua kontak</h1><p className="mt-1 text-xs text-slate-500">Kelola customer yang tersimpan di database sistem utama.</p></div><div className="flex-1 overflow-y-auto p-6"><div className="relative max-w-xl"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, nomor, atau company..." className="h-11 w-full rounded-xl border border-[#e5eaf0] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#36c98a] focus:ring-4 focus:ring-[#dff8e9]"/></div>{loading ? <p className="py-12 text-center text-sm text-slate-400">Memuat data kontak...</p> : error ? <p className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">Data kontak tidak dapat dimuat: {error}</p> : <div className="mt-5 overflow-hidden rounded-xl border border-[#e8edf4] bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="border-b border-[#edf0f5] bg-[#fbfcfe] text-[10px] font-bold text-slate-400"><tr><th className="px-4 py-3">Kontak</th><th className="px-4 py-3">Nomor WhatsApp</th><th className="px-4 py-3">Kota</th><th className="px-4 py-3">Customer Relationship</th></tr></thead><tbody className="divide-y divide-[#f0f2f6]">{matches.map((item) => <tr key={item.id} onClick={() => onSelect({ name: item.name, message: "", time: item.createdAt, phone: item.phone, city: item.city, country: item.country, company: item.company, relationships: item.relationship === "-" ? [] : item.relationship.split(", "), contactType: "customer", avatar: item.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase() })} className="cursor-pointer transition hover:bg-[#f7fcf9]"><td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar initials={item.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}/><div><p className="text-xs font-bold text-[#26334d]">{item.name}</p><p className="mt-0.5 text-[10px] text-slate-400">{formatLocation(item.city, item.country)}</p></div></div></td><td className="px-4 py-3 text-xs text-slate-600">{item.phone}</td><td className="px-4 py-3"><span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-600">{item.company}</span></td><td className="px-4 py-3"><span className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-600">{item.relationship}</span></td></tr>)}</tbody></table></div>{matches.length === 0 && <p className="py-12 text-center text-sm text-slate-400">Kontak tidak ditemukan.</p>}</div>}</div></section>;
}


function SettingsPage({ notify }: { notify: (message: string) => void }) {
  const [notifications, setNotifications] = useState(() => typeof window !== "undefined" && localStorage.getItem("wa_crm_notifications") === "enabled");
  const [permission, setPermission] = useState(() => typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");
  const toggleNotifications = async () => {
    if (notifications) { const registration = await navigator.serviceWorker?.getRegistration("/sw.js"); const subscription = await registration?.pushManager.getSubscription(); if (subscription) await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ endpoint: subscription.endpoint }) }); setNotifications(false); localStorage.setItem("wa_crm_notifications", "disabled"); notify("Notifikasi dimatikan"); return; }
    if (!("Notification" in window)) { notify("Browser ini belum mendukung notifikasi"); return; }
    const result = permission === "granted" ? permission : await Notification.requestPermission();
    setPermission(result);
    if (result !== "granted") { notify("Izin notifikasi belum diberikan"); return; }
    setNotifications(true); localStorage.setItem("wa_crm_notifications", "enabled"); const audio = new Audio("/audio-notif.wav"); void audio.play().catch(() => undefined); new Notification("WA CRM siap", { body: "Notifikasi pesan baru sudah aktif." }); notify("Notifikasi diaktifkan");
    window.dispatchEvent(new Event("wa-crm-notifications-enabled"));
  };
  return <section className="flex min-h-0 flex-1 flex-col bg-[#f7f9fc]"><div className="border-b border-[#e8edf4] bg-white px-6 py-5"><p className="text-[11px] font-semibold text-[#159465]">Workspace</p><h1 className="mt-1 text-xl font-bold text-[#19233b]">Pengaturan</h1><p className="mt-1 text-xs text-slate-500">Atur notifikasi pesan baru pada browser atau aplikasi mobile.</p></div><div className="flex-1 overflow-y-auto p-6"><div className="max-w-2xl rounded-2xl border border-[#d9e9e3] bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-4"><div><h2 className="text-sm font-bold text-[#19233b]">Notifikasi pesan</h2><p className="mt-1 text-xs leading-5 text-slate-500">Aktifkan izin browser agar pesan WhatsApp baru dapat memunculkan notifikasi saat WA CRM dipasang di perangkat mobile.</p><p className="mt-2 text-[10px] text-slate-400">Status izin: {permission === "granted" ? "Diizinkan" : permission === "denied" ? "Ditolak di browser" : permission === "unsupported" ? "Tidak didukung" : "Belum diminta"}</p></div><button onClick={() => void toggleNotifications()} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${notifications ? "bg-[#d9f8e9] text-[#087f73]" : "bg-slate-100 text-slate-400"}`} aria-label={notifications ? "Matikan notifikasi" : "Aktifkan notifikasi"}>{notifications ? <Bell size={17}/> : <BellOff size={17}/>}</button></div><div className="mt-5 flex items-center justify-between rounded-xl bg-[#f4faf7] px-3 py-3"><span className="text-xs font-semibold text-[#315b54]">Notifikasi perangkat</span><button onClick={() => void toggleNotifications()} className={`relative h-6 w-11 rounded-full transition ${notifications ? "bg-[#19aa70]" : "bg-slate-300"}`} aria-label="Toggle notifikasi"><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${notifications ? "right-1" : "left-1"}`}/></button></div></div></div></section>;
}

function LeadsPage({ onSelect, notify }: { onSelect: (contact: Conversation) => void; notify: (message: string) => void }) {
  const [leads, setLeads] = useState<Array<{ id: string; name: string; phone: string; lead_source: string; first_contact_company: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ lead_source: "WhatsApp", first_contact_company: "" });

  const loadLeads = () => fetch("/api/crm-data?resource=leads", { headers: getSessionHeader() }).then(async (response) => { const result = await response.json() as { data?: typeof leads; error?: string }; if (!response.ok) throw new Error(result.error ?? "Data lead tidak dapat dimuat"); setLeads(result.data ?? []); }).catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Data lead tidak dapat dimuat")).finally(() => setLoading(false));
  useEffect(() => { void loadLeads(); }, []);
  const saveLead = async (lead: typeof leads[number]) => { const response = await fetch("/api/crm-data", { method: "PATCH", headers: { "Content-Type": "application/json", ...getSessionHeader() }, body: JSON.stringify({ leadId: lead.id, leadSource: form.lead_source, firstContactCompany: form.first_contact_company }) }); if (response.ok) { notify("Data lead diperbarui"); setEditing(null); void loadLeads(); } };
  return <section className="flex min-h-0 flex-1 flex-col bg-[#f7f9fc]"><div className="border-b border-[#e8edf4] bg-white px-6 py-5"><p className="text-[11px] font-semibold text-[#159465]">Prospek WhatsApp</p><h1 className="mt-1 text-xl font-bold text-[#19233b]">Lead Baru</h1><p className="mt-1 text-xs text-slate-500">Kelola nomor baru sebelum menjadi customer terdaftar.</p></div><div className="flex-1 overflow-y-auto p-6">{loading ? <p className="py-12 text-center text-sm text-slate-400">Memuat lead...</p> : error ? <p className="rounded-xl bg-red-50 p-4 text-sm text-red-600">{error}</p> : <div className="overflow-hidden rounded-xl border border-[#e8edf4] bg-white shadow-sm"><table className="w-full text-left text-xs"><thead className="border-b border-[#edf0f5] bg-[#fbfcfe] text-[10px] font-bold text-slate-400"><tr><th className="px-4 py-3">Lead</th><th className="px-4 py-3">Sumber</th><th className="px-4 py-3">First Contact Company</th><th className="px-4 py-3">Aksi</th></tr></thead><tbody className="divide-y divide-[#f0f2f6]">{leads.map((lead) => <tr key={lead.id}><td className="px-4 py-3"><button onClick={() => onSelect({ name: lead.name, phone: lead.phone, message: "", time: "", company: lead.first_contact_company, avatar: lead.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase(), contactType: "customer", label: "Lead Baru" })} className="text-left"><span className="block font-bold text-[#26334d]">{lead.name}</span><span className="text-[10px] text-slate-400">{lead.phone}</span></button></td><td className="px-4 py-3">{editing === lead.id ? <input value={form.lead_source} onChange={(event) => setForm({ ...form, lead_source: event.target.value })} className="w-full rounded border p-1"/> : lead.lead_source || "-"}</td><td className="px-4 py-3">{editing === lead.id ? <input value={form.first_contact_company} onChange={(event) => setForm({ ...form, first_contact_company: event.target.value })} className="w-full rounded border p-1"/> : lead.first_contact_company || "-"}</td><td className="px-4 py-3">{editing === lead.id ? <button onClick={() => void saveLead(lead)} className="font-semibold text-emerald-600">Simpan</button> : <button onClick={() => { setEditing(lead.id); setForm({ lead_source: lead.lead_source, first_contact_company: lead.first_contact_company }); }} className="font-semibold text-blue-600">Edit</button>}</td></tr>)}</tbody></table>{leads.length === 0 && <p className="py-12 text-center text-sm text-slate-400">Belum ada lead baru.</p>}</div>}</div></section>;
}

function NewConversationModal({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState("");
  const matches = conversations.filter((item) => `${item.name} ${item.message}`.toLowerCase().includes(name.toLowerCase()));
  const exactPhone = /^\+?[\d\s-]{8,}$/.test(name.trim());
  return <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#10203d]/35 p-4 backdrop-blur-sm"><div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="flex items-start justify-between"><div><h2 className="text-base font-bold text-[#19233b]">Mulai percakapan baru</h2><p className="mt-1 text-xs text-slate-500">Cari nama customer atau masukkan nomor WhatsApp.</p></div><button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Tutup"><X size={17}/></button></div><label className="relative mt-5 block text-xs font-semibold text-slate-600">Kontak<input autoFocus value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === "Enter" && name.trim() && onCreate(name.trim())} placeholder="Nama atau +62 812..." className="mt-2 h-10 w-full rounded-lg border border-[#e5eaf0] px-3 text-sm outline-none focus:border-[#36c98a] focus:ring-4 focus:ring-[#dff8e9]"/>{name.trim() && matches.length > 0 && <div className="absolute left-0 right-0 top-[4.5rem] z-10 rounded-lg border border-[#e5eaf0] bg-white p-1 shadow-xl">{matches.slice(0, 4).map((item) => <button key={item.name} onClick={() => onCreate(item.name)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#f1fbf5]"><Avatar initials={item.avatar} online={item.online}/><span><span className="block text-xs font-semibold text-slate-700">{item.name}</span><span className="block text-[10px] text-slate-400">{item.message}</span></span></button>)}</div>}</label>{name.trim() && matches.length === 0 && <p className="mt-3 rounded-lg bg-[#f1fbf5] px-3 py-2 text-[11px] text-[#168e5d]">{exactPhone ? "Nomor belum terdaftar. Chat baru akan dibuat." : "Kontak belum ditemukan. Masukkan nomor WhatsApp untuk chat baru."}</p>}<div className="mt-5 flex justify-end gap-2"><button onClick={onClose} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100">Batal</button><button disabled={!name.trim()} onClick={() => onCreate(name.trim())} className="rounded-lg bg-[#18aa70] px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{exactPhone ? "Mulai chat" : "Buat percakapan"}</button></div></div></div>;
}
function ShoppingCartIcon() { return <span className="text-sm">🛒</span>; }
