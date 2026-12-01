from pathlib import Path
import subprocess,json,datetime,time,re,xml.etree.ElementTree as ET
adb='C:/Users/adria/AppData/Local/Android/Sdk/platform-tools/adb.exe'
out=Path('evidence/agma-reminders-20261130')
test=json.loads((out/'phone-test-event.json').read_text())
deadline=time.time()+50
while True:
 raw=subprocess.check_output([adb,'shell','dumpsys','notification','--noredact'],text=True,encoding='utf-8')
 blocks=re.split(r'(?=NotificationRecord\()',raw)
 hits=[b for b in blocks if b.startswith('NotificationRecord(') and 'pkg=com.agm.cockpit.assistantpilot ' in b.split('\n')[0] and test['id'] in b.split('\n')[0]]
 if hits:
  lines=[l.strip() for b in hits for l in b.splitlines()[:120] if any(t in l for t in ['NotificationRecord(','postTime=','android.title=','android.text=','mChannel=','mCreationTimeMs='])]
  prefs=subprocess.check_output([adb,'shell','run-as','com.agm.cockpit.assistantpilot','cat','shared_prefs/agma_reminders_v1.xml'],text=True,encoding='utf-8')
  records=[json.loads(n.text) for n in ET.fromstring(prefs) if n.get('name','').endswith(':'+test['id'])]
  assert len(records)==1 and records[0]['state']=='DELIVERED'
  record=records[0]
  policy=subprocess.check_output([adb,'shell','dumpsys','window','policy'],text=True,encoding='utf-8')
  power=subprocess.check_output([adb,'shell','dumpsys','power'],text=True,encoding='utf-8')
  result={'status':'PASS','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'notifications':lines,'state':record['state'],'scheduledEpochMs':record['fireAtEpochMs'],'deliveredEpochMs':record['deliveredAtEpochMs'],'delayMs':record['deliveredAtEpochMs']-record['fireAtEpochMs'],'lock':[s.strip() for s in policy.splitlines() if any(t in s for t in ['showing=','inputRestricted=','screenState='])],'power':[s.strip() for s in power.splitlines() if 'mWakefulness=' in s]}
  (out/'notification-observed.json').write_text(json.dumps(result,indent=2));print(json.dumps(result));break
 if time.time()>deadline:print('WAITING_FOR_SCHEDULED_TIME');break
 time.sleep(5)
