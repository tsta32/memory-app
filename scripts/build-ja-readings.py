"""Generate the optional static voice lexicon from the pinned MeCab IPADIC archive."""
import csv, gzip, io, hashlib, re, sys, tarfile
from pathlib import Path

# https://deb.debian.org/debian/pool/main/m/mecab-ipadic/mecab-ipadic_2.7.0-20070801+main.orig.tar.gz
archive = Path(sys.argv[1])
if hashlib.sha256(archive.read_bytes()).hexdigest() != 'b62f527d881c504576baed9c6ef6561554658b175ce6ae0096a60307e49e3523':
    raise ValueError('Unexpected dictionary archive')
base = Path(__file__).resolve().parents[1]
table, names = {}, {}
with tarfile.open(archive) as tar:
    src = 'mecab-ipadic-2.7.0-20070801/'
    license_text = tar.extractfile(src+'COPYING').read().decode('ascii',errors='ignore').strip()
    for f in sorted(tar.getnames()):
        if not f.endswith('.csv'):
            continue
        proper = f[len(src):] in ('Noun.name.csv','Noun.place.csv','Noun.org.csv','Noun.proper.csv')
        target = names if proper else table
        for row in csv.reader(io.TextIOWrapper(tar.extractfile(f),encoding='euc-jp')):
            s, reading, cost = row[0], row[-2], int(row[3])
            if not re.fullmatch('[一-龯々ぁ-ゖーァ-ヶ]{1,10}',s) or not re.search('[一-龯]',s):
                continue
            if not re.fullmatch('[ァ-ヶー]+',reading) or (proper and len(s)<2):
                continue
            kana = ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in reading)
            target[s] = min(target.get(s,(99999,'')),(cost,kana))
# Only include proper names sharing an ordinary reading. Prefer ordinary words.
readings = {r for _,r in table.values()}
for s,(cost,r) in names.items():
    if r in readings and cost<=9300:
        table.setdefault(s,(cost,r))
for s,r in {'行っ':'いっ','行った':'いった','行って':'いって'}.items():
    table[s]=(0,r)
notice = 'Reading index adapted from MeCab IPADIC 2.7.0-20070801.\n'+license_text+'\n'
(base/'IPADIC-NOTICE.txt').write_text(notice,encoding='utf-8')
lines = ''.join(s+' '+r+'\n' for s,(_,r) in sorted(table.items()))
payload = gzip.compress((notice+'\n--READINGS--\n'+lines).encode(),compresslevel=9,mtime=0)
(base/'ja-readings-v1.bin').write_bytes(payload)
print(len(table),len(payload))
