'use client';
import { useState } from 'react';
import styles from '../Admin.module.css';

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function submit(action) {
    setNotice(''); setBusy(true);
    try {
      const result = await fetch('/api/admin/otp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, email, code }),
      });
      const data = await result.json().catch(() => null);
      setNotice(data?.message || 'The authentication server is temporarily unavailable. Please try again.');
      if (result.ok && action === 'send') setSent(true);
      if (result.ok && action === 'verify') window.location.assign('/admin');
    } catch { setNotice('Unable to connect. Please try again.'); }
    finally { setBusy(false); }
  }
  return <main className={styles.screen}>
    <section className={styles.card}>
      <img src="/media/logo.png" width="190" alt="Lexora" />
      <p className={styles.kicker}>Content administration</p>
      <h1>{sent ? 'Check your email' : 'Sign in'}</h1>
      <p>{sent ? 'Enter the verification code sent to your email.' : 'Use your authorised email to receive a one-time code.'}</p>
      {process.env.NEXT_PUBLIC_KEYSTATIC_MODE === 'local' && <p className={styles.notice}>Local preview. Use your authorised address and follow the verification instructions below.</p>}
      <form onSubmit={event => { event.preventDefault(); submit(sent ? 'verify' : 'send'); }}>
        <label htmlFor="email">Email address</label>
        <input id="email" type="email" autoComplete="email" required value={email} disabled={sent || busy} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" />
        {sent && <><label htmlFor="otp">Verification code</label><input id="otp" autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" maxLength={10} value={code} onChange={event => setCode(event.target.value)} placeholder="000000" /></>}
        <button disabled={busy} type="submit">{busy ? 'Please wait…' : sent ? 'Verify and sign in' : 'Send verification code'}</button>
        {sent && <div className={styles.actions}><button type="button" disabled={busy} onClick={() => submit('send')}>Resend code</button><button type="button" disabled={busy} onClick={() => {setSent(false);setCode('');setNotice('');}}>Change email</button></div>}
      </form>
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      <a href="/cinematic">Return to Lexora</a>
    </section>
  </main>;
}
