'use client';

import { signIn, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function LoginPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (session) router.push('/chat');
  }, [session, router]);

  const handleGoogleLogin = async () => {
    setLoading(true);
    await signIn('google', { callbackUrl: '/chat' });
  };

  if (status === 'loading') {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(145deg, #f0fff6, #e0f7ea, #c8f0d8)',
      }}>
        <div style={{
          width: 40,
          height: 40,
          border: '3px solid rgba(46,204,113,0.2)',
          borderTop: '3px solid #2ecc71',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(145deg, #f0fff6 0%, #e0f7ea 50%, #c8f0d8 100%)',
      padding: '20px',
      position: 'relative',
      overflow: 'hidden',
      fontFamily: 'var(--font)',
    }}>

      {/* Background blobs */}
      {[
        { w:500, h:500, bg:'#2ecc71', top:'-150px', left:'-150px', dur:'10s' },
        { w:350, h:350, bg:'#27ae60', bottom:'-100px', right:'-100px', dur:'13s' },
        { w:250, h:250, bg:'#a8f0c6', top:'40%', left:'60%', dur:'8s' },
      ].map((b, i) => (
        <div key={i} style={{
          position: 'fixed',
          width: b.w, height: b.h,
          background: b.bg,
          borderRadius: '50%',
          filter: 'blur(70px)',
          opacity: 0.18,
          top: b.top, left: b.left,
          bottom: (b as any).bottom, right: (b as any).right,
          animation: `blobMove ${b.dur} ease-in-out infinite alternate`,
          pointerEvents: 'none',
          zIndex: 0,
        }} />
      ))}

      {/* Card */}
      <div style={{
        position: 'relative',
        zIndex: 1,
        background: '#fff',
        borderRadius: 28,
        padding: '52px 44px',
        width: '100%',
        maxWidth: 420,
        boxShadow: '0 4px 6px rgba(0,0,0,0.04), 0 20px 60px rgba(46,204,113,0.18), 0 0 0 1px rgba(46,204,113,0.1)',
        textAlign: 'center',
        animation: 'fadeIn 0.5s ease',
      }}>

        {/* Logo */}
        <div style={{
          width: 88,
          height: 88,
          background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
          borderRadius: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
          boxShadow: '0 12px 32px rgba(46,204,113,0.4)',
          animation: 'float 4s ease-in-out infinite',
        }}>
          <svg viewBox="0 0 24 24" fill="white" width="44" height="44">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
          </svg>
        </div>

        {/* Title */}
        <h1 style={{
          fontSize: 30,
          fontWeight: 800,
          color: '#1f2937',
          letterSpacing: '-0.5px',
          marginBottom: 6,
        }}>
          Affu&apos;s JARVIS
        </h1>

        <p style={{
          fontSize: 15,
          color: '#6b7280',
          marginBottom: 8,
        }}>
          Your Personal AI Assistant
        </p>

        <p style={{
          fontSize: 12,
          color: '#9ca3af',
          marginBottom: 36,
          fontStyle: 'italic',
        }}>
          Developed &amp; Designed by Afraz Charaniya
        </p>

        {/* Divider */}
        <div style={{
          height: 1,
          background: 'linear-gradient(90deg, transparent, #e5e7eb, transparent)',
          marginBottom: 28,
        }} />

        {/* Google Button */}
        <button
          onClick={handleGoogleLogin}
          disabled={loading}
          style={{
            width: '100%',
            padding: '14px 20px',
            background: loading ? '#f3f4f6' : '#fff',
            border: '2px solid #e5e7eb',
            borderRadius: 14,
            fontSize: 15,
            fontWeight: 600,
            color: '#374151',
            cursor: loading ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            transition: 'all 0.25s ease',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
            fontFamily: 'var(--font)',
          }}
          onMouseEnter={e => {
            if (!loading) {
              (e.currentTarget as HTMLButtonElement).style.borderColor = '#2ecc71';
              (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 4px 16px rgba(46,204,113,0.2)';
              (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-1px)';
            }
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = '#e5e7eb';
            (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 2px 8px rgba(0,0,0,0.06)';
            (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(0)';
          }}
        >
          {loading ? (
            <>
              <div style={{
                width: 20,
                height: 20,
                border: '2px solid #e5e7eb',
                borderTop: '2px solid #2ecc71',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite',
                flexShrink: 0,
              }} />
              Signing in...
            </>
          ) : (
            <>
              {/* Google SVG */}
              <svg viewBox="0 0 24 24" width="20" height="20" style={{ flexShrink: 0 }}>
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </>
          )}
        </button>

        {/* Info */}
        <p style={{
          marginTop: 20,
          fontSize: 12,
          color: '#9ca3af',
          lineHeight: 1.6,
        }}>
          By continuing, you agree to use this service responsibly.<br/>
          Your chats are private and saved per account.
        </p>

        {/* Footer badge */}
        <div style={{
          marginTop: 28,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          background: '#f0fff6',
          border: '1px solid rgba(46,204,113,0.25)',
          color: '#27ae60',
          fontSize: 12,
          fontWeight: 600,
          padding: '6px 14px',
          borderRadius: 100,
        }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="12" height="12">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          Private &amp; Secure — Affu&apos;s JARVIS
        </div>

      </div>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(12px); }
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
        @keyframes blobMove {
          from { transform: translate(0,0) scale(1); }
          to   { transform: translate(20px,15px) scale(1.08); }
        }
      `}</style>
    </div>
  );
}