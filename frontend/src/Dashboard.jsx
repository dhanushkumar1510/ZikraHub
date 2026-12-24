import { useEffect, useState } from "react";
import { api } from "./api.js";
import { adjustInternalCount, emptySubject, draftError, countdown, formattedDate, isValidMark } from "./domain.js";
import { Brand, BookIcon } from "./App.jsx";

function Status({ completed }) {
  return <span className={"status " + (completed ? "complete" : "draft")}>
    <span aria-hidden="true">{completed ? "✓" : "•"}</span> {completed ? "Completed" : "In progress"}
  </span>;
}

function MarkInput({ label, value, maximum, onChange }) {
  const invalid = !isValidMark(value, maximum);
  return <label>{label}<div className="mark-field">
    <input aria-label={label} aria-invalid={invalid || undefined} className={invalid ? "invalid" : ""}
      maxLength={20} placeholder="—" value={value} onChange={(e) => onChange(e.target.value)}/>
    <span>/ {maximum}</span>
  </div></label>;
}

function SubjectCard({ subject, index, maximums, update, remove, locked }) {
  const set = (key, value) => update({...subject, [key]: value});
  const updateInternal = (i, value) => set("internals", subject.internals.map((mark, j) => i === j ? value : mark));
  const updateAttempt = (i, key, value) => set("attempts", subject.attempts.map((attempt, j) =>
    i === j ? {...attempt, [key]: value} : attempt));
  return <article className="subject-card">
    <div className="subject-header">
      <div className="subject-index">{String(index + 1).padStart(2,"0")}</div>
      <label className="subject-name">Subject name<input placeholder="e.g. Programming in Python"
        maxLength={150} value={subject.name} onChange={e=>set("name",e.target.value)}/></label>
      {!locked && <button type="button" className="danger-text" onClick={remove}>Remove</button>}
    </div>
    <div className="marks-grid">
      {maximums.map((maximum,i)=><MarkInput key={i} label={`Internal ${i+1} mark`}
        maximum={maximum} value={subject.internals[i] || ""} onChange={(value)=>updateInternal(i,value)}/>)}
      <label>External maximum<input type="number" min="0.01" max="99999.99" step="0.01"
        value={subject.external_maximum} onChange={e=>set("external_maximum",e.target.value)}/></label>
      <MarkInput label="External mark" maximum={subject.external_maximum}
        value={subject.external_mark} onChange={(value)=>set("external_mark",value)}/>
    </div>
    <div className="attempt-section">
      <div className="section-row"><h4>Examination attempts</h4>
        {!locked && <button type="button" className="text-button" disabled={subject.attempts.length >= 20}
          onClick={()=>set("attempts",[...subject.attempts,{status:"CURRENT",exam_date:null}])}>+ Add attempt</button>}</div>
      {!subject.attempts.length ? <p className="small muted">No attempts recorded.</p> :
        subject.attempts.map((attempt,i)=><div className="attempt-row" key={i}>
          <span>Attempt {i+1}</span>
          <label><span className="sr-only">Attempt {i+1} status</span><select value={attempt.status} onChange={e=>updateAttempt(i,"status",e.target.value)}>
            <option value="CURRENT">Current</option><option value="PASSED">Passed</option><option value="ARREAR">Arrear</option>
          </select></label>
          <label><span className="sr-only">Attempt {i+1} exam date</span><input type="date" value={attempt.exam_date || ""} onChange={e=>updateAttempt(i,"exam_date",e.target.value || null)}/></label>
          {!locked && <button className="danger-text" type="button" onClick={()=>set("attempts",subject.attempts.filter((_,j)=>j!==i))} aria-label={`Remove attempt ${i+1}`}>×</button>}
        </div>)}
    </div>
  </article>;
}

export default function Dashboard({ notify, logout }) {
  const [summary,setSummary] = useState(null);
  const [semester,setSemester] = useState(1);
  const [draft,setDraft] = useState(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [editName,setEditName] = useState(null);
  const [confirmCourse,setConfirmCourse] = useState(false);
  const [now,setNow] = useState(Date.now());
  const [retry,setRetry] = useState(0);

  async function refreshSummary() {
    const result = await api("/dashboard/");
    setSummary(result);
    return result;
  }

  useEffect(()=>{
    refreshSummary().catch((err)=>setError(err.message));
    const timer = setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[retry]);

  useEffect(()=>{
    let active=true;
    setLoading(true); setDraft(null); setDirty(false); setError("");
    api(`/semesters/${semester}/`).then((result)=>{
      if(active){setDraft(result);setLoading(false);}
    }).catch((err)=>{if(active){setError(err.message);setLoading(false);}});
    return ()=>{active=false;};
  },[semester,retry]);

  useEffect(()=>{
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);

  const profile=summary?.profile;
  const timer=countdown(profile?.course_edit_deadline,now);
  const locked=!!(profile?.course_locked || timer?.locked);
  const allComplete=!!summary && summary.completed_count===summary.total_semesters;
  const percent=summary ? Math.round(summary.completed_count/summary.total_semesters*100) : 0;

  function change(next){setDraft(next);setDirty(true);}
  function pickSemester(number){
    if (number === semester || busy) return;
    if (dirty && !window.confirm("You have unsaved changes. Leave this semester without saving?")) return;
    setSemester(number);
  }

  async function save(complete=false){
    if (!draft || busy || locked) return;
    const problem=draftError(draft,complete);
    if(problem){notify("Check your marks",problem,"error");return;}
    setBusy(true);
    try{
      let result=await api(`/semesters/${semester}/`,{
        method:"PUT", body:{revision:draft.revision,internal_maximums:draft.internal_maximums,subjects:draft.subjects},
      });
      setDraft(result);setDirty(false);
      if(complete){
        result=await api(`/semesters/${semester}/complete/`,{method:"POST",body:{revision:result.revision}});
        setDraft(result);
      }
      await refreshSummary();
      notify(complete?"Semester completed!":"Marks saved successfully!",complete?`Semester ${semester} is complete. Your course progress has been updated.`:"Your Memory Book has been updated.");
    } catch(err){notify("Unable to save",err.message,"error");}
    finally{setBusy(false);}
  }

  async function saveName(e){
    e.preventDefault();if(busy)return;
    setBusy(true);
    try{
      const updated=await api("/me/",{method:"PATCH",body:{full_name:editName.trim()}});
      setSummary(prev=>({...prev,profile:updated}));
      setEditName(null);notify("Profile updated!","Your new name has been saved.");
    }catch(err){notify("Unable to update name",err.message,"error");}
    finally{setBusy(false);}
  }

  async function finishCourse(){
    setConfirmCourse(false);setBusy(true);
    try{
      const result=await api("/course/complete/",{method:"POST",body:{}});
      setSummary(result);
      notify("Congratulations!",`Your Memory Book is complete. You can make final edits until ${formattedDate(result.profile.course_edit_deadline)} IST.`);
    }catch(err){notify("Unable to complete course",err.message,"error");}
    finally{setBusy(false);}
  }

  function exit(){
    if(dirty&&!window.confirm("Sign out without saving your changes?"))return;
    logout();
  }

  return <div className="dashboard">
    <header className="dashboard-header">
      <Brand onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}/>
      <div className="header-right">
        {profile&&<div className="header-user"><span className="avatar">{profile.full_name.slice(0,1).toUpperCase()}</span>
          <span><strong>{profile.full_name}</strong><small>{profile.course.name}</small></span></div>}
        <button className="secondary" onClick={exit}>Sign out</button>
      </div>
    </header>
    <div className="dashboard-layout">
      <aside className="sidebar">
        <section className="sidebar-profile">
          <span className="profile-emblem"><img src="/favicon.svg" alt="" width="52" height="52"/></span>
          <h2>{profile?.full_name || "My Memory Book"}</h2>
          <p>{profile ? `${profile.course.name} · ${profile.admission_year}` : "Academic records"}</p>
          {profile&&<button className="secondary small-button" onClick={()=>setEditName(profile.full_name)}>Edit name</button>}
        </section>
        <div className="sidebar-label">SEMESTERS</div>
        <nav className="semester-navigation" aria-label="Semester navigation">
          {summary?.semesters.map(row=><button className={"semester-nav "+(semester===row.number?"active":"")} key={row.number}
            onClick={()=>pickSemester(row.number)} aria-current={semester===row.number?"page":undefined}>
            <span className="nav-number">{String(row.number).padStart(2,"0")}</span>
            <span>Semester {row.number}</span>
            {row.completed_at?<span className="nav-check">✓</span>:<span className="nav-dot"/>}
          </button>)}
        </nav>
        <div className="sidebar-bottom">Personal academic records.<br/>Not official transcripts.</div>
      </aside>
      <main className="dashboard-main">
        <div className="dashboard-title"><div><p className="eyebrow">YOUR MEMORY BOOK</p><h1>Academic dashboard</h1>
          <p className="muted">Record your marks and keep each semester's memories.</p></div>
          {profile&&<span className="course-tag">{profile.course.category}</span>}</div>
        {error&&<div className="notice error-notice" role="alert">{error}<button className="text-button" onClick={()=>setRetry(r=>r+1)}>Retry</button></div>}
        {summary&&<>
          <section className="overview">
            <div className="progress-card">
              <div><span className="small label-caps">COURSE PROGRESS</span><h2>{summary.completed_count}<span> / {summary.total_semesters}</span></h2><p>Semesters completed</p></div>
              <div className="progress-ring" style={{"--progress":`${percent}%`}}><span>{percent}%</span></div>
              <div className="progress-track"><span style={{width:`${percent}%`}}/></div>
            </div>
            <div className="overview-card"><span className="small label-caps">ADMISSION YEAR</span><h2>{profile.admission_year}</h2><p>{profile.course.name}</p></div>
            <div className="overview-card"><span className="small label-caps">MEMORY BOOK STATUS</span><h2 className="status-heading">{locked?"Locked":profile.course_completed_at?"Editing period":"In progress"}</h2>
              <p>{locked?"View your records anytime":profile.course_completed_at?"Final edits available":"Complete every semester"}</p></div>
          </section>
          {timer&&<div className={"notice "+(locked?"locked-notice":"deadline-notice")}><div><strong>{locked?"Your Memory Book is locked":"Final editing period"}</strong>
            <p>{locked?"All academic marks are read-only.":`${timer.days}d ${timer.hours}h ${timer.minutes}m ${timer.seconds}s remaining. Deadline: ${formattedDate(profile.course_edit_deadline)} IST.`}</p></div></div>}
          {!profile.course_completed_at&&<div className="course-completion"><div><strong>Complete your Memory Book</strong><p>Completing the entire course starts your 15-day final editing period.</p></div>
            <button className="secondary" disabled={!allComplete||busy} onClick={()=>setConfirmCourse(true)}>Complete course</button></div>}
        </>}
        <section className="semester-panel">
          <header className="semester-heading"><div><p className="eyebrow">SEMESTER {String(semester).padStart(2,"0")}</p><h2>Semester {semester} records</h2></div>
            {draft&&<Status completed={draft.completed_at}/>}</header>
          {loading&&<p className="loading">Loading your semester…</p>}
          {draft&&<>
            <fieldset disabled={locked||busy} className="editor-fieldset">
              <div className="exam-config">
                <div className="section-row"><div><h3>Internal examinations</h3><p className="small muted">Configure the number of internal exams and their maximum marks.</p></div>
                  <label className="count-label">Exam count<select value={draft.internal_maximums.length} onChange={(e)=>{
                    const count=Number(e.target.value);
                    if(count<draft.internal_maximums.length&&draft.subjects.some(s=>s.internals.slice(count).some(mark=>mark.trim()))&&!window.confirm("Remove these internal marks?"))return;
                    change(adjustInternalCount(draft,count));
                  }}>{Array.from({length:13},(_,i)=><option key={i} value={i}>{i}</option>)}</select></label></div>
                {!!draft.internal_maximums.length&&<div className="maximum-grid">{draft.internal_maximums.map((maximum,i)=><label key={i}>Internal {i+1} maximum<input type="number" min="0.01" max="99999.99" step="0.01" value={maximum}
                  onChange={e=>change({...draft,internal_maximums:draft.internal_maximums.map((m,j)=>i===j?e.target.value:m)})}/></label>)}</div>}
              </div>
              <div className="section-row subject-section-title"><div><h3>Subjects & marks</h3><p className="small muted">Enter numeric marks, or use a hyphen (-), N/A or NIL where applicable.</p></div>
                {!locked&&<button type="button" className="secondary" disabled={draft.subjects.length>=40} onClick={()=>change({...draft,subjects:[...draft.subjects,emptySubject(draft.internal_maximums.length)]})}>+ Add subject</button>}</div>
              {draft.subjects.length===0?<div className="empty-state"><BookIcon/><h3>No subjects yet</h3><p>Add a subject to begin recording this semester.</p></div>:
                draft.subjects.map((subject,i)=><SubjectCard key={i} subject={subject} index={i} maximums={draft.internal_maximums} locked={locked}
                  update={value=>change({...draft,subjects:draft.subjects.map((s,j)=>i===j?value:s)})}
                  remove={()=>{if(window.confirm("Remove this subject and its marks?"))change({...draft,subjects:draft.subjects.filter((_,j)=>i!==j)});}}/>)}
            </fieldset>
            {!locked&&<div className="save-bar"><span className={"save-state "+(dirty?"unsaved":"")}>{dirty?"Unsaved changes":"All changes saved"}</span>
              <button type="button" className="secondary" disabled={busy} onClick={()=>save(false)}>Save draft</button>
              <button type="button" className="primary" disabled={busy} onClick={()=>save(true)}>{busy?"Saving…":draft.completed_at?"Save & confirm":"Complete semester"}</button></div>}
          </>}
        </section>
        <footer className="dashboard-footer">ZikraHub · Your academic journey, preserved.</footer>
      </main>
    </div>
    {editName!==null&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">
      <button className="close-button" onClick={()=>setEditName(null)} aria-label="Close edit profile">×</button>
      <h2 id="edit-title">Edit your name</h2><p>Update the name displayed throughout your Memory Book.</p>
      <form onSubmit={saveName}><label>Full name<input autoFocus required maxLength={100} value={editName} onChange={e=>setEditName(e.target.value)}/></label>
        <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setEditName(null)}>Cancel</button><button type="submit" className="primary" disabled={busy||!editName.trim()}>Save name</button></div></form>
    </section></div>}
    {confirmCourse&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="course-title">
      <h2 id="course-title">Complete your Memory Book?</h2><p>Your final 15-day editing period starts now. After that, your marks become permanently read-only. This deadline cannot be reset.</p>
      <div className="modal-actions"><button className="secondary" onClick={()=>setConfirmCourse(false)}>Cancel</button><button className="primary" onClick={finishCourse}>Confirm completion</button></div>
    </section></div>}
  </div>;
}
