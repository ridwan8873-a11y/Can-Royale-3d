import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appDir = path.join(androidDir, 'app');
const resDir = path.join(appDir, 'src', 'main', 'res');
const iconsSrcDir = path.join(root, 'public', 'android-icons');

if (!fs.existsSync(androidDir)) {
  console.error('Missing android/ directory. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Copy pre-generated genuine RGBA PNG launcher icons into all mipmap densities
const mipmapDensities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
for (const density of mipmapDensities) {
  const srcIcon = path.join(iconsSrcDir, `mipmap-${density}.png`);
  const targetDir = path.join(resDir, `mipmap-${density}`);
  if (fs.existsSync(srcIcon)) {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(srcIcon, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(srcIcon, path.join(targetDir, 'ic_launcher_round.png'));
  }
}

const fgSrc = path.join(iconsSrcDir, 'foreground-432.png');
if (fs.existsSync(fgSrc)) {
  const xxxTarget = path.join(resDir, 'mipmap-xxxhdpi');
  fs.mkdirSync(xxxTarget, { recursive: true });
  fs.copyFileSync(fgSrc, path.join(xxxTarget, 'ic_launcher_foreground.png'));

  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi']) {
    const tDir = path.join(resDir, `mipmap-${density}`);
    fs.mkdirSync(tDir, { recursive: true });
    fs.copyFileSync(fgSrc, path.join(tDir, 'ic_launcher_foreground.png'));
  }
}

// 2. Ensure Android 8+ adaptive icon XML & dark-navy background match our game logo
const valuesDir = path.join(resDir, 'values');
fs.mkdirSync(valuesDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0C1836</color>
</resources>
`,
  'utf8'
);

const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
fs.mkdirSync(anydpiDir, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

// 3. Update strings.xml with app name
const stringsPath = path.join(valuesDir, 'strings.xml');
fs.writeFileSync(
  stringsPath,
  `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">Can Royale 3D</string>
    <string name="title_activity_main">Can Royale 3D</string>
    <string name="package_name">com.canroyale.tps3d</string>
    <string name="custom_url_scheme">com.canroyale.tps3d</string>
</resources>
`,
  'utf8'
);

// 4. Patch styles.xml for true fullscreen without title/action bar & transparent system bars
const stylesPath = path.join(valuesDir, 'styles.xml');
fs.writeFileSync(
  stylesPath,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Base application theme. -->
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
    </style>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:fitsSystemWindows">false</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
    </style>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="android:fitsSystemWindows">false</item>
    </style>
</resources>
`,
  'utf8'
);

// 4b. Create values-v28/styles.xml with windowLayoutInDisplayCutoutMode="shortEdges"
// This tells modern Android OS (Android 9+) to stretch the game 100% across the notch/cutout
const valuesV28Dir = path.join(resDir, 'values-v28');
fs.mkdirSync(valuesV28Dir, { recursive: true });
fs.writeFileSync(
  path.join(valuesV28Dir, 'styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:fitsSystemWindows">false</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
    </style>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="android:fitsSystemWindows">false</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
    </style>
</resources>
`,
  'utf8'
);

// 5. Update MainActivity.java to enforce edge-to-edge display cutout layout and immersive sticky mode
const javaDir = path.join(appDir, 'src', 'main', 'java', 'com', 'canroyale', 'tps3d');
fs.mkdirSync(javaDir, { recursive: true });
const mainActivityPath = path.join(javaDir, 'MainActivity.java');
const mainActivityContent = `package com.canroyale.tps3d;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        Window window = getWindow();
        if (window != null) {
            window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            window.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams params = window.getAttributes();
                params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(params);
            }
        }
        super.onCreate(savedInstanceState);
        applyEdgeToEdgeFullScreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyEdgeToEdgeFullScreen();
        }
    }

    private void applyEdgeToEdgeFullScreen() {
        Window window = getWindow();
        if (window == null) return;

        window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);

        // 1. Draw into display cutout / notch area so landscape screen is 100% full width (no black bar)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }

        // 2. Hide system bars & navigation pill (immersive sticky)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        }

        View decorView = window.getDecorView();
        if (decorView != null) {
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }
}
`;
fs.writeFileSync(mainActivityPath, mainActivityContent, 'utf8');

// 6. Patch AndroidManifest.xml: force landscape, hardware acceleration, full activity theme, and audio permissions
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  // Ensure activity uses AppTheme.NoActionBar so SplashScreen never locks letterboxing
  manifest = manifest.replace(
    /android:theme="@style\/AppTheme\.NoActionBarLaunch"/g,
    'android:theme="@style/AppTheme.NoActionBar"'
  );

  if (!manifest.includes('android:screenOrientation')) {
    manifest = manifest.replace(
      /<activity\b/,
      '<activity\n            android:screenOrientation="sensorLandscape"\n            android:hardwareAccelerated="true"'
    );
  } else {
    manifest = manifest.replace(
      /android:screenOrientation="[^"]*"/,
      'android:screenOrientation="sensorLandscape"'
    );
  }

  if (!manifest.includes('android.permission.MODIFY_AUDIO_SETTINGS')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n</manifest>'
    );
  }
  if (!manifest.includes('android.permission.RECORD_AUDIO')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n</manifest>'
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// 7. Harden variables.gradle (Capacitor 6 + Java 17 + Android SDK 34)
const varsPath = path.join(androidDir, 'variables.gradle');
if (fs.existsSync(varsPath)) {
  let vars = fs.readFileSync(varsPath, 'utf8');
  vars = vars
    .replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 23')
    .replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 34')
    .replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 34');
  fs.writeFileSync(varsPath, vars, 'utf8');
}

// 8. Harden gradle.properties for CI memory & AndroidX
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf8');
  if (props.includes('org.gradle.jvmargs=')) {
    props = props.replace(
      /org\.gradle\.jvmargs=.*/,
      'org.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8'
    );
  } else {
    props += '\norg.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8\n';
  }
  if (!props.includes('android.useAndroidX=')) {
    props += 'android.useAndroidX=true\n';
  }
  if (!props.includes('android.enableJetifier=')) {
    props += 'android.enableJetifier=true\n';
  }
  fs.writeFileSync(gradlePropsPath, props, 'utf8');
}

// 9. Ensure minifyEnabled is false in android/app/build.gradle so Three.js WebGL is never stripped
const appGradlePath = path.join(appDir, 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  gradle = gradle.replace(/minifyEnabled\s+true/g, 'minifyEnabled false');
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
}

console.log('Android project configured cleanly for Can Royale 3D with edge-to-edge display cutout support.');
