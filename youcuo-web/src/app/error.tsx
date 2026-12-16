'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="wrap inner-page">
      <div className="glass empty-panel">
        <h1>页面暂时无法加载</h1><button className="button primary" type="button" onClick={reset}>重试</button>
      </div>
    </section>
  );
}
