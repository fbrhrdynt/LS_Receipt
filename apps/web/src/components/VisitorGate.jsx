import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/contexts/LanguageContext';

// Visitor log: on the first visit the visitor types a name; this browser keeps a
// random id and the name, and later visits are only logged (a new visit after
// 30 minutes without activity). Events go to /api/visit on this site, whose server forwards them to
// ORVA with the device details. No account and no login.
const KEY = 'receipt.visitor';
const SEEN = 'receipt.visitor.seen';
const TEXT = {
  id: { title: 'Selamat datang di Receipt Generator', desc: 'Sebelum mulai, boleh tahu nama Anda?', label: 'Nama Anda', placeholder: 'mis. Budi Santoso', go: 'Mulai', short: 'Nama minimal 2 huruf.', note: 'Nama dan info perangkat (browser, sistem operasi, ukuran layar) dicatat untuk statistik pengunjung. Isi nota tetap tersimpan di perangkat Anda saja.' },
  en: { title: 'Welcome to Receipt Generator', desc: 'Before you start, may we know your name?', label: 'Your name', placeholder: 'e.g. Jane Doe', go: 'Start', short: 'Name must be at least 2 letters.', note: 'Your name and device details (browser, operating system, screen size) are logged for visitor statistics. Receipt data stays on your device only.' },
};

const newId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
function readVisitor() { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && /^[A-Za-z0-9_-]{8,64}$/.test(v.id) && v.name ? v : null; } catch { return null; } }
function send(kind, visitor, extra = {}) {
  const body = JSON.stringify({ kind, visitor_uid: visitor.id, name: visitor.name, path: location.pathname, referrer: document.referrer ? new URL(document.referrer).host : '',
    screen: `${screen.width}x${screen.height}`, language: navigator.language || '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '', ...extra });
  return fetch('/api/visit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

export default function VisitorGate() {
  const { language } = useLanguage();
  const tx = TEXT[language] || TEXT.id;
  const [visitor, setVisitor] = useState(readVisitor);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const logged = useRef(false);
  const loc = useLocation();

  useEffect(() => {
    if (!visitor || logged.current) return;
    logged.current = true;
    // A visit = first page load after 30 minutes without activity (across tabs).
    const last = Number(localStorage.getItem(SEEN) || 0);
    localStorage.setItem(SEEN, String(Date.now()));
    if (Date.now() - last < 30 * 60000) return;
    send('visit', visitor);
  }, [visitor]);
  // Later page changes inside the app are logged as "action: page" (the first page is part of the visit).
  const firstPath = useRef(loc.pathname);
  useEffect(() => {
    if (!visitor || loc.pathname === firstPath.current) return;
    firstPath.current = null;
    send('action', visitor, { detail: 'buka halaman' });
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault();
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (clean.length < 2) { setError(tx.short); return; }
    const v = { id: readVisitor()?.id || newId(), name: clean };
    localStorage.setItem(KEY, JSON.stringify(v));
    localStorage.setItem(SEEN, String(Date.now()));
    logged.current = true;
    send('register', v);
    setVisitor(v);
  };

  return (
    <Dialog open={!visitor}>
      <DialogContent className="sm:max-w-md [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{tx.title}</DialogTitle>
          <DialogDescription>{tx.desc}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3" noValidate>
          <div className="grid gap-2">
            <Label htmlFor="visitor-name">{tx.label}</Label>
            <Input id="visitor-name" autoFocus autoComplete="name" maxLength={120} value={name} placeholder={tx.placeholder} onChange={(e) => { setName(e.target.value); setError(''); }} aria-invalid={!!error} aria-describedby="visitor-note" />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <Button type="submit">{tx.go}</Button>
          <p id="visitor-note" className="text-xs text-muted-foreground">{tx.note}</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
