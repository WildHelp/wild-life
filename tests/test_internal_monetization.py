from pathlib import Path
import shutil
import tempfile
import unittest
from configure_internal_monetization import configure

FILES=[
 "android/app/build.gradle",
 "android/app/src/main/AndroidManifest.xml",
 *["android/app/src/main/java/com/wildhelp/wildlife/"+name+".java" for name in ["WildAuth","WildBillingCatalog","WildRewardedAds"]]
]
APP="ca-app-pub-1234567890123456~1234567890"
UNIT="ca-app-pub-1234567890123456/0987654321"
DEVICE="0123456789abcdef0123456789abcdef"

class InternalBuild(unittest.TestCase):
 def test_valid_and_invalid_configuration(self):
  with tempfile.TemporaryDirectory() as directory:
   root=Path(directory)
   for name in FILES:
    dest=root/name;dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(name,dest)
   before={name:(root/name).read_bytes() for name in FILES}
   for args in [(None,UNIT,DEVICE),(APP,UNIT,None),("ca-app-pub-3940256099942544~3347511713","ca-app-pub-3940256099942544/5224354917",DEVICE),(APP,"ca-app-pub-1111111111111111/0987654321",DEVICE),(APP,UNIT,"invalid")]:
    with self.assertRaises(ValueError):configure(root,*args)
    self.assertEqual(before,{name:(root/name).read_bytes() for name in FILES})
   configure(root,APP,UNIT,DEVICE)
   code=(root/FILES[4]).read_text()
   self.assertIn("ROLLOUT = true",code)
   self.assertIn("MAX_AD_CONTENT_RATING_G",code)
   self.assertIn("TAG_FOR_UNDER_AGE_OF_CONSENT_TRUE",code)
   self.assertIn("setTagForUnderAgeOfConsent(true)",code)
   self.assertLess(code.index("setTagForUnderAgeOfConsent(true)"),code.index("MobileAds.initialize"))
   self.assertIn(APP,code);self.assertIn(UNIT,code);self.assertIn(DEVICE.upper(),code)
   self.assertIn("WILD LIFE TEST",(root/FILES[0]).read_text())
   self.assertIn("PAID_RECEIPT_ROLLOUT = true",(root/FILES[2]).read_text())
   self.assertIn("PAID_CASE_ROLLOUT = true",(root/FILES[2]).read_text())
   self.assertIn("CHECKOUT_ENABLED = true",(root/FILES[3]).read_text())
   self.assertIn(APP,(root/FILES[1]).read_text())
   self.assertNotIn("3940256099942544",code)
   self.assertEqual(before,{name:Path(name).read_bytes() for name in FILES})
 def test_explicit_app_level_configuration(self):
  with tempfile.TemporaryDirectory() as directory:
   root=Path(directory)
   for name in FILES:
    dest=root/name;dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(name,dest)
   configure(root,APP,UNIT,None,app_test_mode=True)
   code=(root/FILES[4]).read_text()
   self.assertIn('5.5.0-TEST".equals',code)
   self.assertIn('java.util.Collections.emptyList()',code)
   self.assertIn('Test Ad label',code)
   self.assertNotIn('if(!config.isTestDevice(activity))return;',code)
   self.assertIn("versionName '5.5.0-TEST'",(root/FILES[0]).read_text())
   self.assertIn('TAG_FOR_UNDER_AGE_OF_CONSENT_TRUE',code)
   self.assertIn('if(!config.isTestDevice(activity))return;',Path(FILES[4]).read_text())
if __name__=="__main__":unittest.main()
