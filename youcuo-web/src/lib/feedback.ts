export const feedbackKinds = { bug: '游戏报错', suggestion: '体验建议' };
export const feedbackStates = { open: '待处理', working: '处理中', resolved: '已解决' };

const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function localTime(timestamp: number) {
  return time.format(timestamp);
}
