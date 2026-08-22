import React, { useState, useEffect, useRef } from 'react';
import { messages as messagesApi } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Send, Mic, MicOff, Play, Square } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export default function ChatWindow({ orderId }) {
  const { user } = useAuth();
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const mediaRecorder = useRef(null);
  const chunks = useRef([]);

  const bottomRef = useRef(null);

  useEffect(() => {
    messagesApi.list(orderId)
      .then(setMsgs)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [orderId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs]);

  async function sendText(e) {
    e?.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const msg = await messagesApi.send(orderId, text.trim());
      setMsgs(m => [...m, msg]);
      setText('');
    } catch (err) { alert(err.message); }
    finally { setSending(false); }
  }

  // ── Voice recording ────────────────────────────────────────────────────────

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = e => chunks.current.push(e.data);
      mr.onstop = () => {
        const blob = new Blob(chunks.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach(t => t.stop());
      };
      mr.start();
      mediaRecorder.current = mr;
      setRecording(true);
    } catch (e) {
      alert('Microphone access denied. Please allow microphone to send voice notes.');
    }
  }

  function stopRecording() {
    mediaRecorder.current?.stop();
    setRecording(false);
  }

  function cancelVoice() {
    if (recording) mediaRecorder.current?.stop();
    setRecording(false);
    setAudioBlob(null);
    setAudioUrl(null);
  }

  async function sendVoice() {
    if (!audioBlob) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('audio', audioBlob, 'voice.webm');
      const msg = await messagesApi.sendVoice(orderId, fd);
      setMsgs(m => [...m, msg]);
      setAudioBlob(null);
      setAudioUrl(null);
    } catch (err) { alert(err.message); }
    finally { setSending(false); }
  }

  if (loading) return (
    <div className="flex items-center justify-center h-full text-gray-400">Loading chat…</div>
  );

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Messages list */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {msgs.length === 0 && (
          <div className="text-center py-10 text-gray-400 text-sm">
            No messages yet. Start the conversation!
          </div>
        )}
        {msgs.map(msg => {
          const isMe = msg.sender_id === user?.id;
          return (
            <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                isMe ? 'bg-indigo-600 text-white rounded-br-sm' : 'bg-white shadow-sm text-gray-800 rounded-bl-sm'
              }`}>
                {msg.voice_url ? (
                  /* Voice note player */
                  <div className="flex items-center gap-2 min-w-[140px]">
                    <Play size={14} className={isMe ? 'text-white/80' : 'text-indigo-600'} />
                    <audio
                      src={`${API_BASE}${msg.voice_url}`}
                      controls
                      className="h-6 w-32"
                      style={{ filter: isMe ? 'invert(1)' : 'none' }}
                    />
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed">{msg.body}</p>
                )}
                <p className={`text-xs mt-1 ${isMe ? 'text-white/60' : 'text-gray-400'}`}>
                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Voice note preview */}
      {audioUrl && (
        <div className="px-4 py-2 bg-white border-t border-gray-100 flex items-center gap-3">
          <audio src={audioUrl} controls className="flex-1 h-8" />
          <button onClick={cancelVoice} className="text-gray-400 hover:text-red-500 text-xs">Cancel</button>
          <button onClick={sendVoice} disabled={sending}
            className="bg-indigo-600 text-white rounded-xl px-4 py-1.5 text-sm font-semibold disabled:opacity-60">
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      )}

      {/* Input area */}
      {!audioUrl && (
        <div className="px-4 py-3 bg-white border-t border-gray-100 flex items-end gap-2">
          <textarea
            className="flex-1 border border-gray-200 rounded-2xl px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300 max-h-32"
            rows={1}
            placeholder="Type a message…"
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); }
            }}
          />
          {/* Mic button */}
          <button
            type="button"
            onMouseDown={startRecording}
            onMouseUp={stopRecording}
            onTouchStart={startRecording}
            onTouchEnd={stopRecording}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors flex-shrink-0 ${
              recording ? 'bg-red-500 text-white animate-pulse' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
            title="Hold to record voice note"
          >
            {recording ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          {/* Send button */}
          <button
            onClick={sendText}
            disabled={!text.trim() || sending}
            className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors flex-shrink-0"
          >
            <Send size={16} />
          </button>
        </div>
      )}

      {recording && (
        <div className="text-center py-1 text-xs text-red-500 font-medium bg-red-50">
          🔴 Recording… release to stop
        </div>
      )}
    </div>
  );
}
