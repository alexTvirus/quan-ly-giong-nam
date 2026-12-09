// Giọng nói: SpeechRecognition (vi-VN) + Text-to-Speech (vi-VN).
// Giữ đúng hành vi bản demo: bấm để nói 1 lần, không continuous,
// hiển thị lại text để người dùng sửa trước khi xác nhận.

export function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    (u as any).lang = 'vi-VN';
    u.rate = 0.95;
    window.speechSynthesis?.cancel();
    window.speechSynthesis?.speak(u);
  } catch { /* bỏ qua nếu trình duyệt không hỗ trợ */ }
}

export function startSpeechRecognition(onTranscript: (text: string) => void, onEnd: () => void, onError: () => void) {
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) return null;
  try {
    const rec = new SR();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e: any) => {
      const t = e.results[0][0].transcript;
      onTranscript(t);
    };
    rec.onerror = () => onError();
    rec.onend = () => onEnd();
    rec.start();
    return rec;
  } catch {
    onError();
    return null;
  }
}
