import type {CapacitorConfig} from '@capacitor/cli';
const config:CapacitorConfig={
 appId:'app.ideac.personal',appName:'IdeaC',webDir:'dist-native',
 android:{allowMixedContent:false,backgroundColor:'#f6f8fc',includePlugins:['@capacitor/app','@capacitor/preferences']},
 ios:{backgroundColor:'#f6f8fc',contentInset:'never'},
 server:{androidScheme:'https'},
 plugins:{SystemBars:{style:'LIGHT',insetsHandling:'css'}},
};
export default config;
