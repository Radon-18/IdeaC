import {Share,PlusSquare,CheckCircle2} from 'lucide-react';
import {Modal,Flower} from '../components/Common';

export function InstallHelp({onClose}:{onClose:()=>void}){
 const installed=matchMedia('(display-mode: standalone)').matches||!!(navigator as Navigator&{standalone?:boolean}).standalone;
 return <Modal title="安装 IdeaC" compact onClose={onClose}><div className="install-help">
  <div className="install-identity"><Flower size={48}/><div><strong>你的想法，随手打开</strong><p>把 IdeaC 放到 iPad 主屏幕。</p></div></div>
  {installed?<p className="install-done" role="status"><CheckCircle2 size={20}/>你已经从主屏幕打开 IdeaC。</p>:<>
   <ol className="install-steps"><li><span>1</span><div>用 <b>Safari</b> 打开当前站点<a href="/" target="_blank" rel="noopener noreferrer">打开当前站点</a></div></li><li><Share size={19}/><div>点浏览器的<b>分享</b>按钮，再选<b>添加到主屏幕</b>。没有看到时，向下找或点“更多”。</div></li><li><PlusSquare size={19}/><div>如果出现<b>作为网页 App 打开</b>，请开启，然后点<b>添加</b>。</div></li></ol>
   <p className="install-note">这是可安装的网页 App，无需下载 APK。从新图标打开后，若需要登录，用同一个邮箱填写新验证码即可同步想法。</p>
  </>}
  <a className="install-source" href="https://support.apple.com/guide/ipad/ipad8f1f7a29/ipados" target="_blank" rel="noopener noreferrer">查看 Apple 安装说明 ↗</a>
 </div></Modal>;
}
