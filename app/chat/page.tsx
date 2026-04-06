'use client';

import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useRef, useCallback } from 'react';
import Image from 'next/image';

/* ============================================
   TYPES
   ============================================ */
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

/* ============================================
   HELPERS
   ============================================ */
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function timeAgo(ts: number) {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000);
  const h = Math.floor(d / 3600000);
  const days = Math.floor(d / 86400000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function escHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* ============================================
   MARKDOWN RENDERER (client-side)
   ============================================ */
function renderMarkdown(text: string): string {
  if (!text || typeof text !== 'string') return '';

  let html = escHtml(text);

  // Code blocks
  html = html.replace(/```(\w+)?\n?([\s\S]*?)```/g, (_: string, lang: string, code: string) => {
    const l = lang || 'plaintext';
    const safe = btoa(unescape(encodeURIComponent(code.trim())));
    return `<div class="code-wrap">
      <div class="code-head">
        <span class="code-lang">${l}</span>
        <button class="copy-btn" onclick="copyB64('${safe}',this)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
          Copy
        </button>
      </div>
      <pre><code class="hljs">${code.trim()}</code></pre>
    </div>`;
  });

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Headings
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

  // Blockquote
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

  // Unordered list
  html = html.replace(/^[*\-] (.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');

  // Ordered list
  html = html.replace(/^\d+\. (.+)$/gm, '<oli>$1</oli>');
  html = html.replace(/(<oli>.*<\/oli>)/gs, (_: string, m: string) =>
    '<ol>' + m.replace(/<oli>/g, '<li>').replace(/<\/oli>/g, '</li>') + '</ol>'
  );

  // Horizontal rule
  html = html.replace(/^---$/gm, '<hr>');

  // Links
  html = html.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

  // Paragraphs — double newline
  html = html
    .split(/\n\n+/)
    .map((p: string) => {
      p = p.trim();
      if (!p) return '';
      if (/^<(h[1-6]|ul|ol|pre|div|blockquote|hr)/.test(p)) return p;
      return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    })
    .filter(Boolean)
    .join('\n');

  return html;
}

/* ============================================
   STORAGE KEY per user
   ============================================ */
function storageKey(userId: string) {
  return `jarvis_chats_${userId}`;
}

/* ============================================
   MAIN CHAT PAGE
   ============================================ */
export default function ChatPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const toastTimer = useRef<NodeJS.Timeout>();

  const userId = (session?.user as any)?.id || session?.user?.email || 'guest';

  /* ---- Load chats from localStorage ---- */
  useEffect(() => {
    if (!session?.user) return;
    try {
      const raw = localStorage.getItem(storageKey(userId));
      const data = raw ? JSON.parse(raw) : {};
      setChats(data.chats || []);
      setActiveChatId(data.activeChatId || null);
    } catch {
      setChats([]);
      setActiveChatId(null);
    }
  }, [session, userId]);

  /* ---- Save chats ---- */
  const save = useCallback((newChats: Chat[], newActiveId: string | null) => {
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify({
        chats: newChats,
        activeChatId: newActiveId,
      }));
    } catch {}
  }, [userId]);

  /* ---- Auth redirect ---- */
  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login');
  }, [status, router]);

  /* ---- Scroll to bottom ---- */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chats, activeChatId]);

  /* ---- Expose copy function globally ---- */
  useEffect(() => {
    (window as any).copyB64 = (b64: string, btn: HTMLButtonElement) => {
      try {
        const text = decodeURIComponent(escape(atob(b64)));
        navigator.clipboard.writeText(text).then(() => {
          btn.textContent = '✓ Copied!';
          btn.style.color = '#2ecc71';
          setTimeout(() => {
            btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy`;
            btn.style.color = '';
          }, 2000);
        });
      } catch {}
    };
  }, []);

  /* ---- Show toast ---- */
  const showToast = (msg: string, type = 'success') => {
    clearTimeout(toastTimer.current);
    setToast({ msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  /* ---- Get active chat ---- */
  const activeChat = chats.find(c => c.id === activeChatId) || null;

  /* ---- New chat ---- */
  const newChat = () => {
    const chat: Chat = {
      id: genId(),
      title: 'New Chat',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated = [chat, ...chats];
    setChats(updated);
    setActiveChatId(chat.id);
    save(updated, chat.id);
    inputRef.current?.focus();
    if (window.innerWidth <= 768) setSidebarOpen(false);
  };

  /* ---- Switch chat ---- */
  const switchChat = (id: string) => {
    setActiveChatId(id);
    save(chats, id);
    if (window.innerWidth <= 768) setSidebarOpen(false);
  };

  /* ---- Delete chat ---- */
  const deleteChat = (id: string) => {
    const updated = chats.filter(c => c.id !== id);
    const newActive = activeChatId === id
      ? (updated[0]?.id || null)
      : activeChatId;
    setChats(updated);
    setActiveChatId(newActive);
    save(updated, newActive);
    setDeleteTarget(null);
    showToast('Chat deleted');
  };

  /* ---- Send message ---- */
  const sendMessage = async () => {
    if (isGenerating || !input.trim()) return;

    let currentChats = [...chats];
    let currentChatId = activeChatId;

    // Create new chat if needed
    if (!currentChatId) {
      const chat: Chat = {
        id: genId(),
        title: 'New Chat',
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      currentChats = [chat, ...currentChats];
      currentChatId = chat.id;
      setActiveChatId(currentChatId);
    }

    const userMsg: Message = {
      id: genId(),
      role: 'user',
      content: input.trim(),
      timestamp: Date.now(),
    };

    // Add user message
    let updatedChats = currentChats.map(c => {
      if (c.id !== currentChatId) return c;
      const newMsgs = [...c.messages, userMsg];
      return {
        ...c,
        messages: newMsgs,
        title: newMsgs.length === 1 ? input.trim().substring(0, 40) : c.title,
        updatedAt: Date.now(),
      };
    });

    setChats(updatedChats);
    save(updatedChats, currentChatId);
    setInput('');
    setIsGenerating(true);

    // Reset textarea height
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }

    try {
      const chat = updatedChats.find(c => c.id === currentChatId)!;
      const apiMessages = chat.messages.map(m => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: apiMessages }),
      });

      const data = await res.json();

      if (data.error) throw new Error(data.error);

      const assistantMsg: Message = {
        id: genId(),
        role: 'assistant',
        content: data.output || '',
        timestamp: Date.now(),
      };

      updatedChats = updatedChats.map(c => {
        if (c.id !== currentChatId) return c;
        return {
          ...c,
          messages: [...c.messages, assistantMsg],
          updatedAt: Date.now(),
        };
      });

      setChats(updatedChats);
      save(updatedChats, currentChatId!);

    } catch (err: any) {
      const errMsg: Message = {
        id: genId(),
        role: 'assistant',
        content: `**Error:** ${err.message || 'Failed to get response. Please try again.'}`,
        timestamp: Date.now(),
      };

      updatedChats = updatedChats.map(c => {
        if (c.id !== currentChatId) return c;
        return { ...c, messages: [...c.messages, errMsg], updatedAt: Date.now() };
      });

      setChats(updatedChats);
      save(updatedChats, currentChatId!);
      showToast(err.message || 'Request failed', 'error');
    }

    setIsGenerating(false);
    inputRef.current?.focus();
  };

  /* ---- Copy message ---- */
  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content).then(() => showToast('✓ Copied!'));
  };

  /* ---- Export chat ---- */
  const exportChat = () => {
    if (!activeChat || activeChat.messages.length === 0) {
      showToast('No messages to export', 'error');
      return;
    }
    const text = activeChat.messages
      .map(m => `[${m.role === 'user' ? 'You' : "Affu's JARVIS"}] ${new Date(m.timestamp).toLocaleString()}\n${m.content}`)
      .join('\n\n---\n\n');
    const blob = new Blob([`Affu's JARVIS — Chat Export\n${'='.repeat(40)}\n${activeChat.title}\n\n${text}`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarvis-chat-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Chat exported!');
  };

  /* ---- Loading ---- */
  if (status === 'loading') {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(145deg, #f0fff6, #e0f7ea)',
        flexDirection: 'column',
        gap: 16,
      }}>
        <div style={{
          width: 48,
          height: 48,
          border: '3px solid rgba(46,204,113,0.2)',
          borderTop: '3px solid #2ecc71',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <p style={{ color: '#6b7280', fontSize: 14 }}>Loading Affu&apos;s JARVIS...</p>
        <style>{`@keyframes spin { from{transform:rotate(0)} to{transform:rotate(360deg)} }`}</style>
      </div>
    );
  }

  if (!session) return null;

  const user = session.user!;

  /* ============================================
     RENDER
     ============================================ */
  return (
    <div style={{
      display: 'flex',
      height: '100vh',
      overflow: 'hidden',
      background: '#f0fff6',
      fontFamily: 'var(--font)',
      position: 'relative',
    }}>

      {/* ======== SIDEBAR ======== */}
      <aside style={{
        width: sidebarOpen ? 280 : 0,
        minWidth: sidebarOpen ? 280 : 0,
        height: '100vh',
        background: '#fff',
        borderRight: '1px solid #e5e7eb',
        display: 'flex',
        flexDirection: 'column',
        transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)',
        overflow: 'hidden',
        flexShrink: 0,
        zIndex: 100,
      }}>

        {/* Sidebar Header */}
        <div style={{
          padding: '18px 16px',
          borderBottom: '1px solid #f3f4f6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 36,
              background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
              borderRadius: 10,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(46,204,113,0.3)',
              flexShrink: 0,
            }}>
              <svg viewBox="0 0 24 24" fill="white" width="20" height="20">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#1f2937', lineHeight: 1.2 }}>Affu&apos;s JARVIS</div>
              <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>by Afraz Charaniya</div>
            </div>
          </div>
        </div>

        {/* New Chat Button */}
        <div style={{ padding: '12px' }}>
          <button onClick={newChat} style={{
            width: '100%',
            padding: '10px 16px',
            background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
            color: '#fff',
            border: 'none',
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            boxShadow: '0 4px 12px rgba(46,204,113,0.25)',
            transition: 'all 0.2s',
          }}
          onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-1px)')}
          onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="16" height="16">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            New Chat
          </button>
        </div>

        {/* Chat List Label */}
        <div style={{
          padding: '6px 16px',
          fontSize: 11,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.8px',
          color: '#9ca3af',
        }}>
          Recent Chats
        </div>

        {/* Chat List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 8px' }}>
          {chats.length === 0 ? (
            <div style={{
              textAlign: 'center', padding: '32px 16px',
              color: '#9ca3af', fontSize: 13,
            }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>💬</div>
              No chats yet.<br/>Start a new conversation!
            </div>
          ) : chats.map(chat => (
            <div
              key={chat.id}
              onClick={() => switchChat(chat.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '9px 10px',
                borderRadius: 10,
                cursor: 'pointer',
                marginBottom: 2,
                gap: 9,
                background: chat.id === activeChatId ? '#f0fff6' : 'transparent',
                border: chat.id === activeChatId ? '1px solid rgba(46,204,113,0.2)' : '1px solid transparent',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => {
                if (chat.id !== activeChatId)
                  (e.currentTarget as HTMLElement).style.background = '#f9fafb';
              }}
              onMouseLeave={e => {
                if (chat.id !== activeChatId)
                  (e.currentTarget as HTMLElement).style.background = 'transparent';
              }}
            >
              <div style={{
                width: 30, height: 30,
                background: chat.id === activeChatId ? 'rgba(46,204,113,0.12)' : '#f3f4f6',
                borderRadius: 8,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, flexShrink: 0,
              }}>💬</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13,
                  fontWeight: chat.id === activeChatId ? 600 : 500,
                  color: chat.id === activeChatId ? '#27ae60' : '#374151',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight: 1.3,
                }}>
                  {chat.title}
                </div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 1 }}>
                  {timeAgo(chat.updatedAt)} · {chat.messages.length} msgs
                </div>
              </div>
              <button
                onClick={e => { e.stopPropagation(); setDeleteTarget(chat.id); }}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: '#d1d5db', padding: 4, borderRadius: 6,
                  display: 'flex', alignItems: 'center',
                  transition: 'all 0.15s', flexShrink: 0,
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.background = '#fef2f2';
                  (e.currentTarget as HTMLElement).style.color = '#ef4444';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.background = 'none';
                  (e.currentTarget as HTMLElement).style.color = '#d1d5db';
                }}
                title="Delete chat"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="13" height="13">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6l-1 14H6L5 6"/>
                  <path d="M10 11v6M14 11v6M9 6V4h6v2"/>
                </svg>
              </button>
            </div>
          ))}
        </div>

        {/* Sidebar Footer — User info */}
        <div style={{
          padding: '12px',
          borderTop: '1px solid #f3f4f6',
          flexShrink: 0,
        }}>
          {/* User card */}
          <div style={{ position: 'relative' }}>
            <div
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 10px',
                borderRadius: 10,
                cursor: 'pointer',
                background: '#f9fafb',
                border: '1px solid #f3f4f6',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f0fff6'}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = '#f9fafb'}
            >
              {user.image ? (
                <Image
                  src={user.image}
                  alt={user.name || 'User'}
                  width={32}
                  height={32}
                  style={{ borderRadius: '50%', flexShrink: 0 }}
                />
              ) : (
                <div style={{
                  width: 32, height: 32,
                  background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
                  borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', fontSize: 13, fontWeight: 700, flexShrink: 0,
                }}>
                  {(user.name || 'U')[0]}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: '#1f2937',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {user.name}
                </div>
                <div style={{
                  fontSize: 11, color: '#9ca3af',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {user.email}
                </div>
              </div>
              <svg viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" width="14" height="14">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>

            {/* User dropdown */}
            {userMenuOpen && (
              <div style={{
                position: 'absolute',
                bottom: '100%',
                left: 0, right: 0,
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: 12,
                padding: '6px',
                marginBottom: 6,
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                animation: 'fadeIn 0.15s ease',
                zIndex: 50,
              }}>
                <button
                  onClick={exportChat}
                  style={{
                    width: '100%', padding: '9px 12px',
                    background: 'none', border: 'none',
                    borderRadius: 8, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 8,
                    fontSize: 13, color: '#374151', fontWeight: 500,
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f9fafb'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'none'}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="15" height="15">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                  Export Chat
                </button>

                <div style={{ height: 1, background: '#f3f4f6', margin: '4px 0' }} />

                <button
                  onClick={() => signOut({ callbackUrl: '/login' })}
                  style={{
                    width: '100%', padding: '9px 12px',
                    background: 'none', border: 'none',
                    borderRadius: 8, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 8,
                    fontSize: 13, color: '#ef4444', fontWeight: 500,
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#fef2f2'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'none'}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="15" height="15">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                    <polyline points="16 17 21 12 16 7"/>
                    <line x1="21" y1="12" x2="9" y2="12"/>
                  </svg>
                  Sign Out
                </button>
              </div>
            )}
          </div>

          {/* Credit */}
          <div style={{
            marginTop: 10,
            textAlign: 'center',
            fontSize: 10,
            color: '#d1d5db',
            fontStyle: 'italic',
          }}>
            Developed &amp; Designed by Afraz Charaniya
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            display: 'none',
            position: 'fixed', inset: 0,
            background: 'rgba(0,0,0,0.3)',
            zIndex: 99,
            backdropFilter: 'blur(2px)',
          }}
          className="mobile-overlay"
        />
      )}

      {/* ======== MAIN AREA ======== */}
      <main style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        overflow: 'hidden',
        minWidth: 0,
      }}>

        {/* Topbar */}
        <header style={{
          height: 60,
          background: '#fff',
          borderBottom: '1px solid #e5e7eb',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          flexShrink: 0,
          boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Menu toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: '#6b7280', padding: 8, borderRadius: 8,
                display: 'flex', alignItems: 'center',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f3f4f6'}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'none'}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <line x1="3" y1="6" x2="21" y2="6"/>
                <line x1="3" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>

            <div>
              <div style={{
                fontSize: 15, fontWeight: 700, color: '#1f2937',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                maxWidth: 300,
              }}>
                {activeChat ? activeChat.title : "Affu's JARVIS"}
              </div>
              {isGenerating && (
                <div style={{ fontSize: 11, color: '#2ecc71', fontWeight: 500 }}>
                  Thinking...
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* New chat */}
            <button
              onClick={newChat}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: '#6b7280', padding: 8, borderRadius: 8,
                display: 'flex', alignItems: 'center',
                transition: 'all 0.15s',
              }}
              title="New chat"
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f3f4f6'}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'none'}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="18" height="18">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>

            {/* Export */}
            <button
              onClick={exportChat}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: '#6b7280', padding: 8, borderRadius: 8,
                display: 'flex', alignItems: 'center',
                transition: 'all 0.15s',
              }}
              title="Export chat"
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f3f4f6'}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'none'}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="18" height="18">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </button>

            {/* User avatar */}
            <div style={{ marginLeft: 4 }}>
              {user.image ? (
                <Image
                  src={user.image}
                  alt={user.name || 'User'}
                  width={32}
                  height={32}
                  style={{ borderRadius: '50%', cursor: 'pointer', border: '2px solid #e5e7eb' }}
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                />
              ) : (
                <div
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  style={{
                    width: 32, height: 32,
                    background: 'linear-gradient(135deg,#2ecc71,#27ae60)',
                    borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#fff', fontSize: 13, fontWeight: 700,
                    cursor: 'pointer',
                  }}>
                  {(user.name || 'U')[0]}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Messages Area */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px 0',
          scrollBehavior: 'smooth',
        }}>

          {/* Welcome screen */}
          {(!activeChat || activeChat.messages.length === 0) && (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 'calc(100vh - 160px)',
              padding: '24px',
              textAlign: 'center',
              gap: 28,
              animation: 'fadeIn 0.5s ease',
            }}>
              <div>
                <div style={{
                  width: 88,
                  height: 88,
                  background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
                  borderRadius: 26,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  margin: '0 auto 20px',
                  boxShadow: '0 12px 32px rgba(46,204,113,0.35)',
                  animation: 'float 4s ease-in-out infinite',
                }}>
                  <svg viewBox="0 0 24 24" fill="white" width="44" height="44">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
                  </svg>
                </div>
                <h2 style={{ fontSize: 28, fontWeight: 800, color: '#1f2937', marginBottom: 8, letterSpacing: '-0.5px' }}>
                  Affu&apos;s JARVIS
                </h2>
                <p style={{ fontSize: 15, color: '#6b7280', marginBottom: 4 }}>
                  Hello, {user.name?.split(' ')[0]}! How can I help you today?
                </p>
                <p style={{ fontSize: 12, color: '#9ca3af', fontStyle: 'italic' }}>
                  Developed &amp; Designed by Afraz Charaniya
                </p>
              </div>

              {/* Suggestion cards */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: 12,
                maxWidth: 600,
                width: '100%',
              }}>
                {[
                  { icon: '💡', title: 'Explain anything', sub: 'How does machine learning work?' },
                  { icon: '💻', title: 'Write code', sub: 'Build a React component for me' },
                  { icon: '✍️', title: 'Creative writing', sub: 'Write a short story about AI' },
                  { icon: '🔍', title: 'Analyze & summarize', sub: 'Summarize this text for me' },
                ].map((s, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setInput(s.sub);
                      inputRef.current?.focus();
                    }}
                    style={{
                      background: '#fff',
                      border: '1.5px solid #e5e7eb',
                      borderRadius: 16,
                      padding: '14px',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                    onMouseEnter={e => {
                      (e.currentTarget as HTMLElement).style.borderColor = '#2ecc71';
                      (e.currentTarget as HTMLElement).style.background = '#f0fff6';
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
                      (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(46,204,113,0.15)';
                    }}
                    onMouseLeave={e => {
                      (e.currentTarget as HTMLElement).style.borderColor = '#e5e7eb';
                      (e.currentTarget as HTMLElement).style.background = '#fff';
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                      (e.currentTarget as HTMLElement).style.boxShadow = 'none';
                    }}
                  >
                    <span style={{ fontSize: 22, flexShrink: 0, lineHeight: 1 }}>{s.icon}</span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 3 }}>{s.title}</div>
                      <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.4 }}>{s.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {activeChat && activeChat.messages.length > 0 && (
            <div style={{ maxWidth: 800, margin: '0 auto', padding: '0 16px' }}>
              {activeChat.messages.map(msg => (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    gap: 14,
                    marginBottom: 28,
                    animation: 'fadeIn 0.3s ease',
                  }}
                >
                  {/* Avatar */}
                  <div style={{
                    width: 36, height: 36,
                    borderRadius: 10,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, marginTop: 2,
                    background: msg.role === 'user'
                      ? 'linear-gradient(135deg, #2ecc71, #27ae60)'
                      : 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                    color: '#fff',
                    fontSize: 12, fontWeight: 700,
                  }}>
                    {msg.role === 'user'
                      ? (user.image
                        ? <Image src={user.image} alt="" width={36} height={36} style={{ borderRadius: 10, objectFit: 'cover' }} />
                        : (user.name || 'U')[0])
                      : <svg viewBox="0 0 24 24" fill="white" width="18" height="18">
                          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
                        </svg>
                    }
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>
                        {msg.role === 'user' ? (user.name || 'You') : "Affu's JARVIS"}
                      </span>
                      <span style={{ fontSize: 11, color: '#9ca3af' }}>
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    {/* Message body */}
                    <div style={{
                      background: msg.role === 'user' ? 'linear-gradient(135deg,#f0fff6,#e8f8f0)' : '#fff',
                      border: msg.role === 'user' ? '1px solid rgba(46,204,113,0.25)' : '1px solid #e5e7eb',
                      borderRadius: 16,
                      padding: '12px 16px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                    }}>
                      {msg.role === 'user' ? (
                        <p style={{
                          fontSize: 15,
                          color: '#374151',
                          lineHeight: 1.7,
                          margin: 0,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}>
                          {msg.content}
                        </p>
                      ) : (
                        <div
                          className="md-content"
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                          style={{ fontSize: 15, color: '#374151', lineHeight: 1.75 }}
                        />
                      )}
                    </div>

                    {/* Actions */}
                    <div style={{
                      display: 'flex',
                      gap: 4,
                      marginTop: 6,
                      opacity: 0,
                    }}
                    className="msg-actions"
                    >
                      <button
                        onClick={() => copyMessage(msg.content)}
                        style={{
                          background: 'none', border: 'none', cursor: 'pointer',
                          color: '#9ca3af', padding: '4px 8px', borderRadius: 6,
                          fontSize: 12, display: 'flex', alignItems: 'center', gap: 4,
                          transition: 'all 0.15s',
                        }}
                        onMouseEnter={e => {
                          (e.currentTarget as HTMLElement).style.background = '#f3f4f6';
                          (e.currentTarget as HTMLElement).style.color = '#374151';
                        }}
                        onMouseLeave={e => {
                          (e.currentTarget as HTMLElement).style.background = 'none';
                          (e.currentTarget as HTMLElement).style.color = '#9ca3af';
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="12" height="12">
                          <rect x="9" y="9" width="13" height="13" rx="2"/>
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                        </svg>
                        Copy
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Typing indicator */}
              {isGenerating && (
                <div style={{
                  display: 'flex', gap: 14, marginBottom: 28,
                  animation: 'fadeIn 0.3s ease',
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: 10,
                    background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, marginTop: 2,
                  }}>
                    <svg viewBox="0 0 24 24" fill="white" width="18" height="18">
                      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
                    </svg>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
                      Affu&apos;s JARVIS
                    </div>
                    <div style={{
                      background: '#fff', border: '1px solid #e5e7eb',
                      borderRadius: 16, padding: '14px 18px',
                      display: 'inline-flex', gap: 5, alignItems: 'center',
                    }}>
                      {[0, 0.2, 0.4].map((delay, i) => (
                        <div key={i} style={{
                          width: 8, height: 8,
                          background: '#2ecc71', borderRadius: '50%',
                          animation: `bounce 1.4s ease-in-out ${delay}s infinite`,
                        }} />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input Area */}
        <div style={{
          background: '#fff',
          borderTop: '1px solid #e5e7eb',
          padding: '12px 16px 16px',
          flexShrink: 0,
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 8,
            background: '#fff',
            border: `2px solid ${isGenerating ? '#2ecc71' : '#e5e7eb'}`,
            borderRadius: 20,
            padding: '8px 8px 8px 16px',
            transition: 'border-color 0.25s, box-shadow 0.25s',
            maxWidth: 800,
            margin: '0 auto',
            boxShadow: isGenerating ? '0 0 0 4px rgba(46,204,113,0.1)' : '0 1px 3px rgba(0,0,0,0.06)',
          }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 180) + 'px';
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!isGenerating && input.trim()) sendMessage();
                }
              }}
              onFocus={e => {
                e.currentTarget.parentElement!.style.borderColor = '#2ecc71';
                e.currentTarget.parentElement!.style.boxShadow = '0 0 0 4px rgba(46,204,113,0.1)';
              }}
              onBlur={e => {
                if (!isGenerating) {
                  e.currentTarget.parentElement!.style.borderColor = '#e5e7eb';
                  e.currentTarget.parentElement!.style.boxShadow = '0 1px 3px rgba(0,0,0,0.06)';
                }
              }}
              placeholder="Message Affu's JARVIS... (Shift+Enter for new line)"
              disabled={isGenerating}
              rows={1}
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                resize: 'none',
                fontSize: 15,
                lineHeight: 1.6,
                color: '#1f2937',
                background: 'transparent',
                maxHeight: 180,
                overflowY: 'auto',
                padding: '6px 0',
                fontFamily: 'var(--font)',
              }}
            />
            <button
              onClick={sendMessage}
              disabled={isGenerating || !input.trim()}
              style={{
                width: 38, height: 38,
                background: (isGenerating || !input.trim())
                  ? '#e5e7eb'
                  : 'linear-gradient(135deg, #2ecc71, #27ae60)',
                border: 'none',
                borderRadius: 12,
                cursor: (isGenerating || !input.trim()) ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
                transition: 'all 0.2s',
                boxShadow: (isGenerating || !input.trim()) ? 'none' : '0 4px 12px rgba(46,204,113,0.3)',
                color: (isGenerating || !input.trim()) ? '#9ca3af' : '#fff',
              }}
              onMouseEnter={e => {
                if (!isGenerating && input.trim())
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1.08)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
              }}
            >
              {isGenerating ? (
                <div style={{
                  width: 16, height: 16,
                  border: '2px solid rgba(255,255,255,0.3)',
                  borderTop: '2px solid #9ca3af',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                }} />
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="16" height="16">
                  <line x1="22" y1="2" x2="11" y2="13"/>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"/>
                </svg>
              )}
            </button>
          </div>

          <p style={{
            textAlign: 'center',
            fontSize: 11,
            color: '#9ca3af',
            marginTop: 8,
            maxWidth: 800,
            marginLeft: 'auto',
            marginRight: 'auto',
          }}>
            Affu&apos;s JARVIS — Developed &amp; Designed by Afraz Charaniya
          </p>
        </div>
      </main>

      {/* ======== DELETE MODAL ======== */}
      {deleteTarget && (
        <div
          onClick={() => setDeleteTarget(null)}
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0,0,0,0.4)',
            zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: 20, padding: 32,
              maxWidth: 360, width: 'calc(100% - 32px)',
              textAlign: 'center',
              boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
              animation: 'fadeIn 0.2s ease',
            }}
          >
            <div style={{ fontSize: 42, marginBottom: 14 }}>🗑️</div>
            <h3 style={{ fontSize: 18, color: '#1f2937', marginBottom: 8 }}>Delete Chat?</h3>
            <p style={{ fontSize: 14, color: '#6b7280', marginBottom: 24, lineHeight: 1.5 }}>
              This chat will be permanently deleted and cannot be recovered.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                onClick={() => setDeleteTarget(null)}
                style={{
                  padding: '10px 24px', background: '#f3f4f6',
                  border: 'none', borderRadius: 10,
                  fontSize: 14, fontWeight: 600, color: '#374151',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#e5e7eb'}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = '#f3f4f6'}
              >
                Cancel
              </button>
              <button
                onClick={() => deleteChat(deleteTarget)}
                style={{
                  padding: '10px 24px', background: '#ef4444',
                  border: 'none', borderRadius: 10,
                  fontSize: 14, fontWeight: 600, color: '#fff',
                  cursor: 'pointer', transition: 'all 0.15s',
                  boxShadow: '0 4px 12px rgba(239,68,68,0.3)',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.background = '#dc2626';
                  (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.background = '#ef4444';
                  (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======== TOAST ======== */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: 90, left: '50%',
          transform: 'translateX(-50%)',
          background: toast.type === 'error'
            ? 'linear-gradient(135deg, #ef4444, #dc2626)'
            : 'linear-gradient(135deg, #27ae60, #1e8449)',
          color: '#fff',
          padding: '10px 20px',
          borderRadius: 100,
          fontSize: 13, fontWeight: 500,
          zIndex: 2000,
          boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
          animation: 'fadeIn 0.3s ease',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
        }}>
          {toast.msg}
        </div>
      )}

      {/* Global styles */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50%       { transform: translateY(-8px); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes bounce {
          0%, 80%, 100% { transform: scale(0.8); opacity: 0.5; }
          40%           { transform: scale(1.2); opacity: 1; }
        }
        @keyframes blobMove {
          from { transform: translate(0,0) scale(1); }
          to   { transform: translate(20px,15px) scale(1.08); }
        }

        /* Message hover actions */
        .msg-actions { opacity: 0; transition: opacity 0.2s; }
        div:hover > div > .msg-actions { opacity: 1; }

        /* Markdown content */
        .md-content p { margin-bottom: 10px; }
        .md-content p:last-child { margin-bottom: 0; }
        .md-content h1 { font-size: 22px; font-weight: 700; color: #1f2937; margin: 18px 0 10px; }
        .md-content h2 { font-size: 19px; font-weight: 700; color: #1f2937; margin: 16px 0 8px; }
        .md-content h3 { font-size: 16px; font-weight: 700; color: #1f2937; margin: 14px 0 6px; }
        .md-content ul, .md-content ol { padding-left: 22px; margin-bottom: 10px; }
        .md-content li { margin-bottom: 4px; }
        .md-content strong { font-weight: 700; color: #1f2937; }
        .md-content em { font-style: italic; }
        .md-content blockquote {
          border-left: 3px solid #2ecc71;
          padding: 8px 14px;
          background: #f0fff6;
          border-radius: 0 8px 8px 0;
          color: #4b5563;
          margin: 10px 0;
          font-style: italic;
        }
        .md-content a { color: #27ae60; text-decoration: none; border-bottom: 1px solid rgba(46,204,113,0.4); }
        .md-content a:hover { border-color: #27ae60; }
        .md-content hr { border: none; border-top: 1px solid #e5e7eb; margin: 14px 0; }
        .md-content .inline-code {
          font-family: 'Consolas','Monaco','Courier New',monospace;
          font-size: 13px;
          background: rgba(46,204,113,0.1);
          border: 1px solid rgba(46,204,113,0.2);
          color: #1e8449;
          padding: 2px 6px;
          border-radius: 5px;
        }

        /* Code blocks */
        .code-wrap {
          margin: 12px 0;
          border-radius: 12px;
          overflow: hidden;
          border: 1px solid #e5e7eb;
        }
        .code-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 14px;
          background: #1e1e2e;
          border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .code-lang {
          font-size: 12px;
          color: rgba(255,255,255,0.6);
          font-family: 'Consolas','Monaco',monospace;
          font-weight: 500;
        }
        .copy-btn {
          background: rgba(255,255,255,0.1);
          border: 1px solid rgba(255,255,255,0.2);
          color: rgba(255,255,255,0.8);
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 12px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 5px;
          transition: all 0.2s;
          font-weight: 500;
        }
        .copy-btn:hover { background: rgba(255,255,255,0.2); color: white; }
        .code-wrap pre {
          margin: 0;
          padding: 16px;
          background: #1e1e2e;
          overflow-x: auto;
        }
        .code-wrap code {
          font-family: 'Consolas','Monaco','Courier New',monospace;
          font-size: 13px;
          line-height: 1.7;
          color: #cdd6f4;
        }

        /* Mobile */
        @media (max-width: 768px) {
          .mobile-overlay { display: block !important; }
        }
      `}</style>
    </div>
  );
}