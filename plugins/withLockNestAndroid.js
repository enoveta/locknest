/**
 * Adds LockNest's own Android code to the generated android/ project:
 * the app blocker (an Accessibility service), the installed-apps bridge and
 * the intruder camera module. Runs during `npx expo prebuild`.
 */
const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withStringsXml,
  withAppBuildGradle,
} = require('expo/config-plugins');

const SOURCE = path.join(__dirname, '..', 'native', 'android');
const SERVICE = '.AppLockAccessibilityService';
const LOCK_ACTIVITY = '.LockActivity';

function copyNativeFiles(config) {
  return withDangerousMod(config, [
    'android',
    async cfg => {
      const root = cfg.modRequest.platformProjectRoot;
      const pkg = cfg.android.package;
      const javaDir = path.join(root, 'app', 'src', 'main', 'java', ...pkg.split('.'));
      fs.mkdirSync(javaDir, { recursive: true });
      for (const file of fs.readdirSync(path.join(SOURCE, 'java'))) {
        fs.copyFileSync(path.join(SOURCE, 'java', file), path.join(javaDir, file));
      }
      // res/xml (blocker settings) and res/values (lock screen theme).
      for (const folder of fs.readdirSync(path.join(SOURCE, 'res'))) {
        const target = path.join(root, 'app', 'src', 'main', 'res', folder);
        fs.mkdirSync(target, { recursive: true });
        for (const file of fs.readdirSync(path.join(SOURCE, 'res', folder))) {
          fs.copyFileSync(path.join(SOURCE, 'res', folder, file), path.join(target, file));
        }
      }
      return cfg;
    },
  ]);
}

function addManifestEntries(config) {
  return withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest;

    AndroidConfig.Permissions.ensurePermissions(cfg.modResults, ['android.permission.CAMERA']);

    // Lets LockNest switch its blocker on itself, once a computer has granted
    // it (adb shell pm grant com.locknest android.permission.WRITE_SECURE_SETTINGS).
    // Ungranted, it does nothing and the Settings route is used.
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] ?? 'http://schemas.android.com/tools';
    manifest['uses-permission'] = (manifest['uses-permission'] ?? []).filter(
      p => p.$['android:name'] !== 'android.permission.WRITE_SECURE_SETTINGS',
    );
    manifest['uses-permission'].push({
      $: {
        'android:name': 'android.permission.WRITE_SECURE_SETTINGS',
        'tools:ignore': 'ProtectedPermissions',
      },
    });

    // Package visibility on Android 11+: LockNest only needs the apps in the
    // app drawer (to list and lock them) and the home screen apps (so the
    // blocker never blocks the home screen). No QUERY_ALL_PACKAGES.
    manifest.queries = manifest.queries ?? [];
    for (const category of ['android.intent.category.LAUNCHER', 'android.intent.category.HOME']) {
      const has = manifest.queries.some(query =>
        (query.intent ?? []).some(intent =>
          (intent.category ?? []).some(c => c.$['android:name'] === category),
        ),
      );
      if (!has) {
        manifest.queries.push({
          intent: [
            {
              action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
              category: [{ $: { 'android:name': category } }],
            },
          ],
        });
      }
    }

    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);

    // The native passcode screen: its own task, never in Recents, opens at once.
    app.activity = (app.activity ?? []).filter(a => a.$['android:name'] !== LOCK_ACTIVITY);
    app.activity.push({
      $: {
        'android:name': LOCK_ACTIVITY,
        'android:exported': 'false',
        'android:theme': '@style/LockNestLockTheme',
        'android:launchMode': 'singleTask',
        'android:taskAffinity': 'com.locknest.lock',
        'android:excludeFromRecents': 'true',
        'android:screenOrientation': 'portrait',
        'android:configChanges': 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize',
        'android:windowSoftInputMode': 'stateAlwaysHidden',
      },
    });
    app.service = (app.service ?? []).filter(s => s.$['android:name'] !== SERVICE);
    app.service.push({
      $: {
        'android:name': SERVICE,
        'android:label': '@string/app_name',
        'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
        'android:exported': 'false',
      },
      'intent-filter': [
        { action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }] },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/app_lock_accessibility_service',
          },
        },
      ],
    });
    return cfg;
  });
}

function addStrings(config) {
  return withStringsXml(config, cfg => {
    const strings = [
      [
        'locknest_accessibility_description',
        'LockNest uses this to see which app you open, so it can ask for your passcode before a locked app opens. LockNest does not read or collect anything you type or see.',
      ],
      ['locknest_accessibility_summary', 'Asks for your passcode before locked apps open'],
    ];
    for (const [name, value] of strings) {
      cfg.modResults = AndroidConfig.Strings.setStringItem(
        [{ $: { name }, _: value }],
        cfg.modResults,
      );
    }
    return cfg;
  });
}

function registerPackage(config) {
  return withMainApplication(config, cfg => {
    let src = cfg.modResults.contents;
    if (!src.includes('InstalledAppsPackage()')) {
      src = src.replace(
        /PackageList\(this\)\.packages\.apply \{/,
        'PackageList(this).packages.apply {\n          add(InstalledAppsPackage())',
      );
      if (!src.includes('InstalledAppsPackage()')) {
        throw new Error('withLockNestAndroid: could not register InstalledAppsPackage in MainApplication');
      }
    }
    cfg.modResults.contents = src;
    return cfg;
  });
}

/**
 * Windows limits file paths to 260 characters, and native (C++) build files
 * nest very deeply. Build them in a short folder on Windows.
 */
const SHORT_CXX = `
// LockNest: short native build folder on Windows (260-character path limit).
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
    android.externalNativeBuild.cmake.buildStagingDirectory = file("C:/lnb/cxx")
}

// LockNest: one smaller APK per processor type, with compressed native code.
android {
    packagingOptions {
        jniLibs {
            useLegacyPackaging = true
            // Phones are ARM; leave out the Intel (emulator) code some libraries ship.
            excludes += ["lib/x86/**", "lib/x86_64/**"]
        }
    }
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a"
            universalApk true
        }
    }
}

// LockNest: sign with the Google Play upload key when the build is given
// -PlocknestUploadProps=<file> (storeFile, storePassword, keyAlias, keyPassword).
// The key and its passwords stay outside the project.
if (project.hasProperty("locknestUploadProps")) {
    def uploadProps = new Properties()
    file(project.property("locknestUploadProps")).withInputStream { uploadProps.load(it) }
    android {
        signingConfigs {
            upload {
                storeFile file(uploadProps["storeFile"])
                storePassword uploadProps["storePassword"]
                keyAlias uploadProps["keyAlias"]
                keyPassword uploadProps["keyPassword"]
            }
        }
        buildTypes.release.signingConfig signingConfigs.upload
    }
}
`;

function shortNativeBuildPath(config) {
  return withAppBuildGradle(config, cfg => {
    if (!cfg.modResults.contents.includes('C:/lnb/cxx')) {
      cfg.modResults.contents += SHORT_CXX;
    }
    return cfg;
  });
}

module.exports = function withLockNestAndroid(config) {
  config = shortNativeBuildPath(config);
  config = copyNativeFiles(config);
  config = addManifestEntries(config);
  config = addStrings(config);
  config = registerPackage(config);
  return config;
};
