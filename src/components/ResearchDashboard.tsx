import React, { useState } from 'react';
const scenarios = ['QR Connection', 'Signing Conversation', 'Signing Correction', 'Speaking Conversation', 'Speaking Correction'];
interface RecordRow { participant: string; scenario: string; seconds: number; completion: string; assistance: string; errors: string; comprehension: string; comments: string }
export function ResearchDashboard() {
  const [participant, setParticipant] = useState('P001');
  const [scenario, setScenario] = useState(scenarios[0]);
  const [started, setStarted] = useState<number | null>(null);
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [completion, setCompletion] = useState('Completed');
  const [assistance, setAssistance] = useState('None');
  const [errors, setErrors] = useState('');
  const [comprehension, setComprehension] = useState('Not assessed');
  const [comments, setComments] = useState('');
  const exportCsv = () => {
    const fields: (keyof RecordRow)[] = ['participant','scenario','seconds','completion','assistance','errors','comprehension','comments'];
    const quote = (v: unknown) => '"' + String(v).replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
    const csv = [fields.join(','), ...rows.map(row => fields.map(key => quote(row[key])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'enme-research.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <main className="workspace"><h1>Enme researcher dashboard</h1><p>Anonymous observations stored in this page only. Export before closing. Do not enter names or conversation content.</p>
    <form className="edit-panel" onSubmit={e => { e.preventDefault(); if (started === null) return; setRows(previous => [...previous, {participant, scenario, seconds: Math.round((performance.now()-started)/1000), completion, assistance, errors, comprehension, comments}]); setStarted(null); setErrors(''); setComments(''); }}>
      <label>Anonymous participant ID<input required pattern="P[0-9]{3,6}" value={participant} disabled={started !== null} onChange={e => setParticipant(e.target.value)} /></label>
      <label>Independent scenario<select value={scenario} disabled={started !== null} onChange={e => setScenario(e.target.value)}>{scenarios.map(s => <option key={s}>{s}</option>)}</select></label>
      <p>Run each scenario from a fresh session. For correction scenarios, change a private draft and verify the complete message before Send.</p>
      <button type="button" className="btn" disabled={started !== null || !/^P\d{3,6}$/.test(participant)} onClick={() => setStarted(performance.now())}>Start task timer</button>
      <label>Task Completion<select value={completion} onChange={e => setCompletion(e.target.value)}><option>Completed</option><option>Partially completed</option><option>Not completed</option></select></label>
      <label>Assistance Required<select value={assistance} onChange={e => setAssistance(e.target.value)}><option>None</option><option>Verbal prompt</option><option>Direct assistance</option></select></label>
      <label>Errors &amp; Recovery<textarea value={errors} onChange={e => setErrors(e.target.value)} /></label>
      <label>System Status Comprehension<select value={comprehension} onChange={e => setComprehension(e.target.value)}><option>Not assessed</option><option>Understood</option><option>Partially understood</option><option>Not understood</option></select></label>
      <label>Comments<textarea value={comments} onChange={e => setComments(e.target.value)} /></label>
      <button className="btn" type="submit" disabled={started === null}>Finish task and record observation</button>
    </form><p role="status">{started === null ? `${rows.length} observations recorded` : 'Task timer running'}</p><button className="btn" disabled={!rows.length} onClick={exportCsv}>Export CSV</button>
    <table><caption>Task observations</caption><thead><tr><th>ID</th><th>Scenario</th><th>Seconds</th><th>Completion</th></tr></thead><tbody>{rows.map((row,i) => <tr key={i}><td>{row.participant}</td><td>{row.scenario}</td><td>{row.seconds}</td><td>{row.completion}</td></tr>)}</tbody></table>
  </main>;
}
