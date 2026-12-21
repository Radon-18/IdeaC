import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './space/space.css';
import './mobile/mobile.css';
import './constellation.css';
import './mobile/ipad-review.css';
import './mobile/trial.css';
import './theme/theme.css';
import './mobile/account.css';
import './mobile/comfort.css';
import './space/connections.css';
import './mobile/editing-status.css';
import './visual-hierarchy.css';
class ErrorBoundary extends React.Component<{children:React.ReactNode},{error:string|null}>{
 state:{error:string|null}={error:null};
 static getDerivedStateFromError(error:Error){return {error:error.message};}
 render(){return this.state.error?<main className="boot"><h1>暂时无法打开资料库</h1><p>{this.state.error}</p><p>请检查浏览器是否允许本地存储。不要清除站点数据，以免丢失未同步记录。</p><button onClick={()=>location.reload()}>重新加载</button></main>:this.props.children;}
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);

