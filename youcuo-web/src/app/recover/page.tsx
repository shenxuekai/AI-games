import { Recovery } from './recovery';
export const dynamic='force-dynamic';
export const metadata={title:'找回口令',robots:{index:false,follow:false}};
export default function RecoveryPage(){
  return <section className="wrap inner-page player-space">
    <a href="/me" className="text-link">← 返回登录</a>
    <Recovery/>
  </section>;
}
