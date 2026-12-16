import { TransitionLink } from '@/animations/route-motion';

export default function NotFound() {
  return (
    <section className="wrap inner-page">
      <div className="glass empty-panel">
        <h1>页面未找到</h1><TransitionLink className="button primary" href="/games">返回游戏库</TransitionLink>
      </div>
    </section>
  );
}
