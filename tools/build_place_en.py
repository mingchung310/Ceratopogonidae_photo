# 產生 lib/place-en.js（縣市、鄉鎮官方英文名）。用法：npm pack taiwan-atlas 解壓後 python tools/build_place_en.py <package 資料夾>
import json,re,sys
src=sys.argv[1]
def props(f):
    t=json.load(open(f,encoding='utf-8'))
    for o in t['objects'].values():
        for g in o['geometries']:
            if 'COUNTYENG' in g.get('properties',{}): yield g['properties']
n=lambda s:s.replace('台','臺')
counties={}; towns={}
for p in props(src+'/counties-10t.json'): counties[n(p['COUNTYNAME'])]=p['COUNTYENG']
for p in [q for q in props(src+'/towns-10t.json') if 'TOWNENG' in q]: towns[n(p['COUNTYNAME'])+'|'+n(p['TOWNNAME'])]=p['TOWNENG']
out='''// 臺灣縣市、鄉鎮市區的官方英文名稱（內政部國土測繪中心圖資 TOWNENG/COUNTYENG 欄位，經 taiwan-atlas 轉出；政府資料開放授權第 1 版）
// 英文模式下把採集地的縣市、鄉鎮顯示成英文用；由 tools/build_place_en.py 產生，請勿手動修改
window.PLACE_EN = {
 "counties": %s,
 "towns": %s
};
''' % (json.dumps(dict(sorted(counties.items())),ensure_ascii=False), json.dumps(dict(sorted(towns.items())),ensure_ascii=False))
open('lib/place-en.js','w',encoding='utf-8').write(out)
print(len(counties),len(towns))
