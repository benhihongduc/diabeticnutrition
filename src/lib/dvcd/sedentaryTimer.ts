// MODULE 9 – Nhắc đứng dậy sau 30 phút (PDF tr. 34–36, lớp SedentaryReminderTimer).
// Khác bản mẫu: tính theo mốc thời gian (không trôi khi tab bị trình duyệt làm chậm), có resume/autoRepeat,
// chỉ một bộ đếm hoạt động tại một thời điểm, và KHÔNG hứa gửi thông báo khi website đã đóng.
export type TimerState = 'idle' | 'running' | 'paused';
export type ReminderMsg = { title: string; body: string };

export const REMINDER_TITLE = 'Đã ngồi 30 phút — Hãy đứng dậy vận động nhẹ!';
export const REMINDER_BODY = 'Đứng dậy đi lại hoặc giãn cơ vài phút giúp kiểm soát đường huyết tốt hơn.';

export class SedentaryReminderTimer {
  private static active: SedentaryReminderTimer | null = null; // chỉ một bộ đếm chạy tại một thời điểm
  private intervalSeconds: number;
  private remaining: number;
  private deadline = 0;
  private timerId: ReturnType<typeof setInterval> | null = null;
  state: TimerState = 'idle';
  autoRepeat: boolean;
  private onTick: (formatted: string, remaining: number, state: TimerState) => void;
  private onRemind: (m: ReminderMsg) => void;

  constructor(o: { minutes?: number; autoRepeat?: boolean; onTick?: SedentaryReminderTimer['onTick']; onRemind?: (m: ReminderMsg) => void } = {}) {
    this.intervalSeconds = (o.minutes ?? 30) * 60;
    this.remaining = this.intervalSeconds;
    this.autoRepeat = o.autoRepeat ?? false;
    this.onTick = o.onTick ?? (() => {});
    this.onRemind = o.onRemind ?? (() => {});
  }

  // Trả về 'granted' | 'denied' | 'default' | 'unsupported'. Gọi khi người dùng bấm Bắt đầu.
  async requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'default') { try { return await Notification.requestPermission(); } catch { return 'default'; } }
    return Notification.permission;
  }

  async start(): Promise<NotificationPermission | 'unsupported'> {
    if (this.state === 'running') return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    const prev = SedentaryReminderTimer.active;
    if (prev && prev !== this) prev.pause();
    SedentaryReminderTimer.active = this;
    const perm = await this.requestNotificationPermission();
    this.deadline = Date.now() + this.remaining * 1000;
    this.state = 'running';
    this.timerId = setInterval(() => this.tick(), 500);
    this.emit();
    return perm;
  }
  pause(): void {
    if (this.state !== 'running') return;
    this.remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
    this.clear(); this.state = 'paused'; this.emit();
  }
  resume(): Promise<NotificationPermission | 'unsupported'> { return this.start(); }
  reset(): void { this.clear(); this.remaining = this.intervalSeconds; this.state = 'idle'; if (SedentaryReminderTimer.active === this) SedentaryReminderTimer.active = null; this.emit(); }
  destroy(): void { this.clear(); if (SedentaryReminderTimer.active === this) SedentaryReminderTimer.active = null; }

  private tick(): void {
    const left = Math.ceil((this.deadline - Date.now()) / 1000);
    if (left <= 0) {
      this.trigger();
      if (this.autoRepeat) { this.remaining = this.intervalSeconds; this.deadline = Date.now() + this.remaining * 1000; }
      else { this.clear(); this.remaining = this.intervalSeconds; this.state = 'idle'; if (SedentaryReminderTimer.active === this) SedentaryReminderTimer.active = null; }
    } else this.remaining = left;
    this.emit();
  }
  private trigger(): void {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try { new Notification(REMINDER_TITLE, { body: REMINDER_BODY }); } catch { /* bỏ qua; vẫn có thông báo trong trang */ }
    }
    this.onRemind({ title: REMINDER_TITLE, body: REMINDER_BODY }); // luôn hiện trong trang
  }
  private clear(): void { if (this.timerId) { clearInterval(this.timerId); this.timerId = null; } }
  private emit(): void { this.onTick(SedentaryReminderTimer.format(this.remaining), this.remaining, this.state); }
  static format(total: number): string {
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
}
