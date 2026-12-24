import { useEffect, useMemo, useState } from "react";
import { api, tokens } from "./api.js";
import { eligibleYear } from "./domain.js";
import Dashboard from "./Dashboard.jsx";

export function BookIcon({ className = "" }) {
  return <svg className={className} width="31" height="31" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M3.5 6.5h7c3 0 5.5 1.7 5.5 4 0-2.3 2.5-4 5.5-4h7v20h-7c-3 0-5.5 1.5-5.5 3-1-1.5-3.5-3-5.5-3h-7z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M16 10.5v18M7 11h4.5M7 15h4.5M20 11h4.5M20 15h4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
  </svg>;
}
export function Brand({ onClick }) {
  return <button type="button" className="brand" onClick={onClick} aria-label="ZikraHub home">
    <span className="brand-icon"><img src="/favicon.svg" alt="" width="45" height="45"/></span>
    <span><strong>Zikra<span className="brand-accent">Hub</span></strong><small>Academic Memory Book</small></span>
  </button>;
}
export function Dialog({ title, message, kind = "success", children, onClose, action = "Continue", onAction }) {
  useEffect(() => {
    const listener = (event) => { if (event.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <button className="close-button" aria-label="Close dialog" onClick={onClose}>×</button>
      <div className={"modal-icon " + kind} aria-hidden="true">{kind === "success" ? "✓" : kind === "error" ? "!" : "i"}</div>
      <h2 id="dialog-title">{title}</h2>
      {message && <p>{message}</p>}
      {children}
      <button className="primary wide" autoFocus onClick={onAction || onClose}>{action}</button>
    </section>
  </div>;
}

function Landing({ go }) {
  return <div className="landing">
    <header className="site-header"><Brand onClick={() => go("home")} />
      <nav><button className="text-button" onClick={() => go("login")}>Sign in</button>
        <button className="primary" onClick={() => go("register")}>Create account</button></nav>
    </header>
    <main className="hero">
      <section className="hero-copy">
        <div className="eyebrow"><span/> YOUR ACADEMIC JOURNEY</div>
        <h1>Every mark.<br/><em>Every memory.</em></h1>
        <p>Keep your academic milestones together in a personal Memory Book. Record marks, revisit semester achievements, and preserve the story of your course.</p>
        <div className="hero-actions"><button className="primary large" onClick={() => go("register")}>Start your Memory Book <span aria-hidden="true">↗</span></button>
          <button className="secondary large" onClick={() => go("login")}>Sign in</button></div>
        <div className="hero-proof"><span>✓ Private records</span><span>✓ Semester by semester</span><span>✓ Your own account</span></div>
      </section>
      <div className="book-stage">
        <div className="book-shadow"/>
        <div className="book">
          <div className="book-spine"/>
          <div className="book-frame">
            <img className="book-logo" src="/ZikraHub.svg" alt="ZikraHub — Preserve your memories" width="320" height="270"/>
            <div className="book-rule"/>
            <span className="book-subtitle">MY ACADEMIC MEMORY BOOK</span>
            <div className="book-lines"><span/><span/><span/></div>
            <span className="book-inscription">Your journey, preserved.</span>
          </div>
        </div>
      </div>
    </main>
    <section className="landing-features">
      <article><h3>Organize your marks</h3><p>Internal exams, external marks, and attempts — all in one place.</p></article>
      <article><h3>Track every semester</h3><p>Build your own record for each subject and see your course progress.</p></article>
      <article><h3>Preserve your memories</h3><p>Review your completed Memory Book during a 15-day editing window.</p></article>
    </section>
    <footer className="site-footer"><span>ZikraHub</span><span>Personal memories, not official academic records.</span></footer>
  </div>;
}

const INITIAL_REGISTER = { full_name: "", email: "", phone: "", password: "", course: "", admission_year: "" };
function Auth({ page, go, notify, onLogin }) {
  const [fields, setFields] = useState(INITIAL_REGISTER);
  const [courses, setCourses] = useState([]);
  const [courseError, setCourseError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetConfirm, setResetConfirm] = useState("");
  useEffect(() => {
    if (page !== "register") return;
    api("/courses/", { auth: false }).then(setCourses).catch((error) => setCourseError(error.message));
  }, [page]);
  const course = courses.find((item) => item.code === fields.course);
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => Array.from({length: currentYear - 1959}, (_, i) => currentYear - i), [currentYear]);
  const update = (key) => (e) => setFields((prev) => ({ ...prev, [key]: e.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (page === "register") {
        if (!course || !eligibleYear(fields.admission_year, course.total_semesters, currentYear)) {
          throw new Error("Choose a course and admission year for a currently enrolled student.");
        }
        await api("/register/", { auth: false, method: "POST", body: { ...fields, admission_year: Number(fields.admission_year) } });
        notify("Registration successful!", "Your account and semester records are ready.", "success", () => go("login"), "Continue to login");
      } else if (page === "login") {
        const data = await api("/login/", { auth: false, method: "POST", body: { email: fields.email, password: fields.password } });
        tokens.set(data);
        try {
          const profile = await api("/me/");
          notify("Login successful!", `Welcome back, ${profile.full_name}.`, "success", onLogin, "Open Memory Book");
        } catch (error) { tokens.clear(); throw error; }
      } else if (page === "forgot") {
        const data = await api("/password/reset/", { auth: false, method: "POST", body: { email: fields.email } });
        notify("Reset request received", data.message, "info", () => go("login"), "Back to sign in");
      } else {
        if (fields.password !== resetConfirm) throw new Error("Passwords do not match.");
        const params = new URLSearchParams(location.search);
        await api("/password/confirm/", { auth: false, method: "POST", body: {
          uid: params.get("uid") || "", token: params.get("token") || "", password: fields.password,
        }});
        tokens.clear();
        notify("Password updated!", "You can now sign in with your new password.", "success", () => {
          history.replaceState({}, "", "/"); go("login");
        }, "Sign in");
      }
    } catch (error) {
      notify(page === "login" ? "Unable to sign in" : "Please check your details", error.message, "error");
    } finally { setBusy(false); }
  }

  const title = { register: "Create your Memory Book", login: "Welcome back", forgot: "Reset your password", reset: "Choose a new password" }[page];
  return <div className="auth-layout">
    <aside className="auth-side">
      <Brand onClick={() => go("home")}/>
      <div><img className="auth-logo" src="/ZikraHub.svg" alt="ZikraHub — Preserve your memories" width="320" height="270"/><h2>Your academic story.<br/>Beautifully preserved.</h2><p>A private record of your marks and milestones, made for you.</p></div>
      <span className="auth-side-note">ZikraHub · Academic Memory Book</span>
    </aside>
    <main className="auth-main">
      <button className="back-button" onClick={() => { if (page === "reset") history.replaceState({}, "", "/"); go("home"); }}>← Home</button>
      <section className={"auth-card " + (page === "register" ? "register-card" : "")}>
        <p className="eyebrow">{page === "register" ? "GET STARTED" : page === "login" ? "MEMORY BOOK" : "ACCOUNT SECURITY"}</p>
        <h1>{title}</h1>
        <p className="muted">{page === "register" ? "Tell us a little about your academic journey." : page === "login" ? "Sign in to continue your academic journey." : "Keep your account secure."}</p>
        <form onSubmit={submit}>
          {page === "register" && <label>Full name<input required maxLength={100} value={fields.full_name} onChange={update("full_name")} autoComplete="name" placeholder="Enter your full name"/></label>}
          {page !== "reset" && <label>Email address<input required type="email" value={fields.email} onChange={update("email")} autoComplete="email" placeholder="you@example.com"/></label>}
          {page === "register" && <label>Phone number<input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={fields.phone} onChange={(e) => setFields((p) => ({...p, phone:e.target.value.replace(/\D/g, "").slice(0,10)}))} placeholder="10-digit mobile number"/></label>}
          {page === "register" && <div className="form-grid">
            <label>Course<select required value={fields.course} onChange={update("course")}><option value="">Select your course</option>
              {courses.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
            <label>Admission year<select required value={fields.admission_year} onChange={update("admission_year")}>
              <option value="">Select year</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select></label>
          </div>}
          {courseError && <p role="alert" className="inline-error">{courseError}</p>}
          {course && <p className="course-preview">{course.category} · {course.total_semesters} semesters</p>}
          {page !== "forgot" && <label>Password<div className="password-field">
            <input aria-label="Password" type={showPassword ? "text" : "password"} required minLength={page === "login" ? 1 : 8} maxLength={128}
              autoComplete={page === "login" ? "current-password" : "new-password"} value={fields.password} onChange={update("password")} placeholder={page === "login" ? "Enter your password" : "Minimum 8 characters"}/>
            <button type="button" className="text-button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button>
          </div></label>}
          {page === "reset" && <label>Confirm password<input type="password" required minLength={8} value={resetConfirm} onChange={(e) => setResetConfirm(e.target.value)} autoComplete="new-password"/></label>}
          {page === "login" && <button type="button" className="text-button forgot" onClick={() => go("forgot")}>Forgot password?</button>}
          <button type="submit" className="primary wide large" disabled={busy || (page === "register" && courses.length === 0)}>{busy ? "Please wait…" : {register: "Create account", login: "Sign in", forgot: "Send reset link", reset: "Update password"}[page]}</button>
        </form>
        <p className="auth-switch">{page === "register" ? "Already have an account?" : page === "login" ? "New to ZikraHub?" : "Remember your password?"} <button className="text-button" onClick={() => go(page === "login" ? "register" : "login")}>{page === "login" ? "Create account" : "Sign in"}</button></p>
      </section>
    </main>
  </div>;
}

export default function App() {
  const [page, setPage] = useState(() => location.pathname === "/reset-password" ? "reset" : tokens.access ? "dashboard" : "home");
  const [popup, setPopup] = useState(null);
  const go = (next) => { setPopup(null); setPage(next); window.scrollTo(0,0); };
  function notify(title, message, kind = "success", onAction, action) {
    setPopup({title, message, kind, onAction, action});
  }
  const closePopup = () => {
    const callback = popup?.onAction;
    setPopup(null);
    callback?.();
  };
  useEffect(() => {
    const listener = () => { setPage("login"); setPopup({title:"Session expired", message:"Please sign in again.", kind:"info"}); };
    window.addEventListener("mm:expired", listener);
    return () => window.removeEventListener("mm:expired", listener);
  }, []);
  const logout = async () => {
    try { if (tokens.refresh) await api("/logout/", { method:"POST", body:{refresh:tokens.refresh} }); }
    catch { /* local session still cleared */ }
    tokens.clear(); go("login");
  };
  return <>
    {page === "home" ? <Landing go={go}/> : page === "dashboard" ?
      <Dashboard notify={notify} logout={logout}/> :
      <Auth key={page} page={page} go={go} notify={notify} onLogin={() => go("dashboard")}/>}
    {popup && <Dialog {...popup} onClose={closePopup} onAction={closePopup}/>}
  </>;
}
