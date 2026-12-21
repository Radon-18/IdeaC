package app.ideac.personal;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onNewIntent(android.content.Intent intent) {
        setIntent(intent);
        super.onNewIntent(intent);
        if (getBridge() != null) getBridge().triggerWindowJSEvent("ideac:activity");
    }
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(IdeaCFilesPlugin.class);
        registerPlugin(IdeaCBriefsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
