// Tạo file lịch (.ics) để thêm lịch nhắc vào ứng dụng Lịch trên điện thoại.
// Sự kiện lặp lại hằng ngày, giờ "trôi" theo múi giờ của máy, có chuông nhắc đúng giờ.

export type CalendarReminder = {
  id?: string;
  title: string;
  time_of_day: string; // "08:00" hoặc "08:00:00"
  description?: string;
};

const pad = (n: number): string => String(n).padStart(2, '0');

const parseTime = (t: string): { h: number; m: number } => {
  const match = /^(\d{1,2}):(\d{2})/.exec(t.trim());
  const h = match ? Math.min(23, Number(match[1])) : 8;
  const m = match ? Math.min(59, Number(match[2])) : 0;
  return { h, m };
};

const localStamp = (d: Date, h: number, m: number): string =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(h)}${pad(m)}00`;

const utcStamp = (d: Date): string =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

const escapeText = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Chuẩn .ics: mỗi dòng tối đa 75 byte, dòng dài phải gập bằng "CRLF + khoảng trắng".
const foldLine = (line: string): string => {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // dòng tiếp theo có 1 khoảng trắng đầu dòng
    if (bytes + b > limit) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  if (cur) parts.push(cur);
  return parts.join('\r\n ');
};

export const buildIcs = (reminders: CalendarReminder[], now: Date = new Date()): string => {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bua Lanh//Lich nhac//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Bữa Lành – Lịch nhắc',
  ];
  reminders.forEach((r, i) => {
    const { h, m } = parseTime(r.time_of_day);
    const endTotal = h * 60 + m + 15;
    const endH = Math.floor(endTotal / 60) % 24;
    const endM = endTotal % 60;
    const uid = `${r.id ?? `${i}-${r.title}-${pad(h)}${pad(m)}`}@bualanh`.replace(/\s+/g, '-');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${localStamp(now, h, m)}`,
      `DTEND:${localStamp(now, endH, endM)}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeText(r.title)}`,
      ...(r.description ? [`DESCRIPTION:${escapeText(r.description)}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(r.title)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
};

// Tải/mở file .ics: iPhone sẽ hỏi "Thêm vào Lịch", Android mở ứng dụng Lịch.
export const downloadIcs = (reminders: CalendarReminder[], filename = 'lich-nhac-bua-lanh.ics'): void => {
  if (reminders.length === 0) return;
  const blob = new Blob([buildIcs(reminders)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// Liên kết thêm vào Google Calendar (hữu ích cho Android), lặp lại hằng ngày.
export const googleCalendarUrl = (r: CalendarReminder, now: Date = new Date()): string => {
  const { h, m } = parseTime(r.time_of_day);
  const endTotal = h * 60 + m + 15;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: r.title,
    dates: `${localStamp(now, h, m)}/${localStamp(now, Math.floor(endTotal / 60) % 24, endTotal % 60)}`,
    recur: 'RRULE:FREQ=DAILY',
    details: r.description ?? 'Nhắc từ Bữa Lành',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
};
