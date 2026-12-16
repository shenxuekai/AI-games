import { Messages } from './messages';

// The shared footer depends on whether the process serves the local site or the phone preview.
export const dynamic = 'force-dynamic';
export const metadata={title:'消息中心',robots:{index:false,follow:false}};

export default function MessagesPage() {
  return <section className="wrap inner-page social-page">
    <Messages />
  </section>;
}
