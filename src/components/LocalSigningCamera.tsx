import React, { useEffect, useRef, useState } from 'react';
export function LocalSigningCamera({ onInterpret }: { onInterpret(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [state, setState] = useState<'idle' | 'requesting' | 'active'>('idle');
  const [error, setError] = useState('');
  const stop = () => { generation.current++; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; if(video.current) video.current.srcObject = null; setState('idle'); };
  useEffect(() => { const hidden = () => { if(document.hidden) stop(); }; document.addEventListener('visibilitychange',hidden); return () => { generation.current++; stream.current?.getTracks().forEach(t => t.stop()); document.removeEventListener('visibilitychange',hidden); }; }, []);
  const start = async () => {
    const attempt = ++generation.current; setState('requesting'); setError('');
    try { const media = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
      if(attempt !== generation.current) {media.getTracks().forEach(t => t.stop());return;}
      stream.current = media; if(video.current) video.current.srcObject = media; setState('active');
    } catch { if(attempt === generation.current) {setState('idle');setError('Camera unavailable. Allow camera access on a secure connection, or type your message.');} }
  };
  return <section aria-label="Local signing camera"><video ref={video} autoPlay playsInline muted style={{width:'100%', maxHeight:280, objectFit:'cover', borderRadius:24, display:state === 'active' ? 'block' : 'none'}} /><p>Local camera preview · interpretation is MOCK. No video is uploaded or recognized.</p>
    <button className="btn btn--secondary" type="button" onClick={state === 'idle' ? start : stop}>{state === 'idle' ? 'Open local camera' : state === 'requesting' ? 'Cancel camera request' : 'Cancel camera capture'}</button>
    {state === 'active' && <button className="btn btn--primary" type="button" onClick={() => {stop();onInterpret();}}>Finish capture · use MOCK interpretation</button>}
    {error && <p role="alert">{error}</p>}</section>;
}
