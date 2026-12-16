import { SettingsPanel } from './settings';

export const metadata={title:'账号设置',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default function AccountPage() {
  return <section className="wrap inner-page player-space">
    <a href="/me" className="text-link">← 返回个人中心</a>
    <header className="page-heading"><h1>账号设置</h1><p>管理公开资料、口令和已登录的设备。</p></header>
    <SettingsPanel/>
  </section>;
}
