"""Configure a disposable CI workspace for a single internal acceptance bundle.
Never run this on production sources or commit the generated files.
All identifiers must be supplied; no demo/production fallback.
"""
from pathlib import Path
import os,re

def configure(root,app_id,unit_id,device_id,app_test_mode=False):
    if not re.fullmatch(r'ca-app-pub-[0-9]{16}~[0-9]{10}',app_id or '') or not re.fullmatch(r'ca-app-pub-[0-9]{16}/[0-9]{10}',unit_id or ''):
        raise ValueError('Configure real AdMob app and rewarded unit IDs')
    if app_id.split('~')[0]!=unit_id.split('/')[0] or '3940256099942544' in app_id:
        raise ValueError('AdMob IDs must belong to the same non-demo publisher')
    if type(app_test_mode) is not bool:
        raise ValueError('Explicit boolean app test mode required')
    if (not app_test_mode or device_id) and not re.fullmatch(r'[0-9a-fA-F]{32}',device_id or ''):
        raise ValueError('Configure the registered SDK test-device ID or explicitly select app-level testing')
    app=Path(root)/'android/app'
    java=app/'src/main/java/com/wildhelp/wildlife'
    changes={
      java/'WildAuth.java': [('PAID_RECEIPT_ROLLOUT = false','PAID_RECEIPT_ROLLOUT = true'),('PAID_CASE_ROLLOUT = false','PAID_CASE_ROLLOUT = true')],
      java/'WildBillingCatalog.java': [('CHECKOUT_ENABLED = false','CHECKOUT_ENABLED = true')],
      java/'WildRewardedAds.java': [('ROLLOUT = false','ROLLOUT = true'),('INTERNAL_TEST_DEVICE_ID = ""','INTERNAL_TEST_DEVICE_ID = "'+(device_id or '').upper()+'"'),('ca-app-pub-3940256099942544~3347511713',app_id),('ca-app-pub-3940256099942544/5224354917',unit_id)],
      app/'src/main/AndroidManifest.xml': [('ca-app-pub-3940256099942544~3347511713',app_id)],
      app/'build.gradle': [("resValue 'string', 'app_name', 'WILD LIFE'","resValue 'string', 'app_name', 'WILD LIFE TEST'"),("versionName '5.5.0'","versionName '5.5.0-TEST'")]
    }
    if app_test_mode:
        # Only for the exact version registered in AdMob Test apps. Never a production fallback.
        changes[java/'WildRewardedAds.java'] += [
            ('if(!INTERNAL_TEST_DEVICE_ID.matches("[0-9A-Fa-f]{32}"))return;', 'try { if(!"5.5.0-TEST".equals(activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName))return; } catch(Exception e){return;}'),
            ('.setTestDeviceIds(java.util.Collections.singletonList(INTERNAL_TEST_DEVICE_ID))', '.setTestDeviceIds(INTERNAL_TEST_DEVICE_ID.isEmpty()?java.util.Collections.emptyList():java.util.Collections.singletonList(INTERNAL_TEST_DEVICE_ID))'),
            ('if(!config.isTestDevice(activity))return;', '// App-level test mode is configured in AdMob for this exact version. Confirm Test Ad label on device before interaction.')]
    pending={}
    for path,pairs in changes.items():
        text=path.read_text(encoding='utf-8')
        for old,new in pairs:
            if text.count(old)!=1:raise ValueError('Unexpected internal build marker: '+path.name)
            text=text.replace(old,new,1)
        pending[path]=text
    for path,text in pending.items():path.write_text(text,encoding='utf-8')

if __name__=='__main__':
    configure(Path.cwd(),os.environ.get('WILD_TEST_ADMOB_APP_ID'),os.environ.get('WILD_TEST_ADMOB_UNIT_ID'),os.environ.get('WILD_TEST_ADMOB_DEVICE_ID'),os.environ.get('WILD_TEST_ADMOB_APP_MODE')=='true')
