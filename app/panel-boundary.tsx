"use client";
import {Component,type ReactNode} from 'react';
import {RefreshCw,Download} from 'lucide-react';

export default class PanelBoundary extends Component<{children:ReactNode;onRetry:()=>Promise<void>},{failed:boolean;reload:boolean;busy:boolean}> {
 state={failed:false,reload:false,busy:false};
 static getDerivedStateFromError(error:Error){return {failed:true,reload:/chunk|dynamically imported|module script|importing a module/i.test(error.message)};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <section className="recovery-card" role="alert"><span className="eyebrow">VAMOS CONTINUAR A VIAGEM</span><h1>Esta parte não abriu.</h1><p>Tentem abrir novamente. Se estiverem sem sinal, a viagem salva continua disponível neste aparelho.</p><div><button className="button green" disabled={this.state.busy} onClick={async()=>{if(this.state.reload){location.reload();return;}this.setState({busy:true});try{await this.props.onRetry();this.setState({failed:false,busy:false});}catch{this.setState({busy:false});}}}><RefreshCw size={18}/>{this.state.busy?'Tentando abrir…':'Tentar novamente'}</button><a className="button" href="/offline.html"><Download size={18}/>Abrir viagem salva</a><button className="text-button" onClick={()=>location.reload()}>Atualizar o aplicativo</button></div><small>Atualizar não apaga o roteiro nem as alterações salvas neste aparelho.</small></section>;
 }
}
