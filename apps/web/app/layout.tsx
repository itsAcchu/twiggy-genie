import './style.css';
import './landing.css';
import './floating-genie.css';
import './commerce-pages.css';
import './genie-chat-page.css';
import './mcp-page.css';
import './preferences-page.css';
import './live-cart.css';
import './workspace-layout.css';
import './discovery-polish.css';
import './intelligence.css';
import './group-order.css';
import './order-history.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'Twiggy Genie — Crave it. Ask for it. Genie gets it.',description:'MCP-native food commerce. Discover food in your own words, review your cart, and confirm your simulated order with Genie.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
