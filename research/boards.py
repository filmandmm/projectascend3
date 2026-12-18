"""Read only public listing pages. Only fetch configured boards and bounded same-site detail paths."""
import concurrent.futures, json, re, subprocess, time, sys
from urllib.parse import urljoin, urlsplit
from html.parser import HTMLParser
from html import unescape

sources = {
 'Skip':'https://edskip.com/',
 'Teamed for Learning':'https://www.teamedforlearning.com/job-board/',
 'EdSurge':'https://jobsboard.edsurge.com/jobs/',
 'ATD':'https://jobs.td.org/jobs/',
 'HigherEdJobs':'https://www.higheredjobs.com/search/remote.cfm',
 'Inside Higher Ed':'https://careers.insidehighered.com/jobs/',
 'EDUCAUSE':'https://jobs.educause.edu/jobs/',
 'Tech Jobs for Good':'https://techjobsforgood.com/jobs/',
 'Idealist':'https://www.idealist.org/en/jobs',
 'Work for Good':'https://www.workforgood.org/jobs/',
 'Philanthropy News Digest':'https://philanthropynewsdigest.org/jobs',
 'Foundation List':'https://www.foundationlist.org/nonprofit-jobs-california',
 'Built In':'https://builtin.com/jobs/remote/edtech',
 'HiringCafe':'https://hiringcafe.com/',
 'Remote Rocketship':'https://www.remoterocketship.com/us/jobs/instructional-designer/',
 'Welcome to the Jungle':'https://www.welcometothejungle.com/en/jobs',
 'Wellfound':'https://wellfound.com/remote',
 'FlexJobs':'https://www.flexjobs.com/remote-jobs/education-training',
}

def fetch(url):
    for attempt in range(2):
        p=subprocess.run(['curl','-sSL','--proto','=https','--max-redirs','4','--max-time','14','--max-filesize','8000000','-w','\n%{http_code} %{url_effective}',url],capture_output=True,timeout=18)
        body,_,meta=p.stdout.rpartition(b'\n')
        code,end=meta.decode().split(' ',1)
        if code=='429' or (code not in ('000','502','503','504') and not p.returncode): break
        if not attempt: time.sleep(1)
    return int(code),end,body.decode(errors='replace') if not p.returncode else ''

from pathlib import Path
from datetime import datetime
render = {'ATD':'.job-card', 'EDUCAUSE':'.job-card', 'Idealist':'a[href*="-job/"]',
          'Work for Good':'[class*="@container/card"]', 'Welcome to the Jungle':'a[href*="/jobs/"]'}
more = {'Remote Rocketship':['https://www.remoterocketship.com/us/jobs/project-manager/']}

def clean(value, limit=200):
    if not isinstance(value,str): return ''
    text = ' '.join(unescape(re.sub(r'<[^>]*>', ' ', value[:10000])).split())
    if re.search(r'ignore (?:all |the )?(?:previous|prior)|system prompt|disregard (?:all|prior) instructions|javascript:',text,re.I): return ''
    return text[:limit]

def date(value):
    for fmt in ('%Y-%m-%d','%b %d, %Y'):
        try: return datetime.strptime(value[:10] if fmt.startswith('%Y') else value,fmt).date().isoformat()
        except (TypeError,ValueError): pass
    return ''

def parse(name,url,body):
    from bs4 import BeautifulSoup
    s=BeautifulSoup(body,'html.parser')
    rows=[]
    def add(company,title,link,location='',description='',employment='',posted='',direct=False,closing=''):
        company,title=clean(company),clean(title)
        if not title or not company or not link: return
        link=urljoin(url,link.strip())
        p=urlsplit(link)
        if p.scheme!='https' or not p.hostname or p.username or p.password or len(link)>1200: return
        if not direct and p.hostname!=urlsplit(url).hostname: return
        rows.append(dict(company=company,title=title,url=link,location=clean(location),description=clean(description,2500),
                         employment=clean(employment),posted=date(posted),closing=date(closing),direct=direct))
    def txt(a,sel):
        x=a.select_one(sel)
        return x.get_text(' ',strip=True) if x else ''
    def state(): return json.loads(s.select_one('#__NEXT_DATA__').string)['props']['pageProps']
    for script in s.select('script[type="application/ld+json"]'):
        try: data=json.loads(script.string)
        except (ValueError,TypeError): continue
        for j in (data if isinstance(data,list) else data.get('@graph',[data]) if isinstance(data,dict) else []):
            if not isinstance(j,dict) or j.get('@type')!='JobPosting': continue
            org=j.get('hiringOrganization')
            if isinstance(org,dict): add(org.get('name'),j.get('title'),j.get('url') or url,j.get('jobLocationType'),j.get('description'),j.get('employmentType'),j.get('datePosted'),True,j.get('validThrough'))
    if rows: return rows
    if name=='Skip':
        for j in json.JSONDecoder().raw_decode(body.split('__SSR_LOAD_HOME_PAGE_JOBS = ')[1])[0]['jobs']:
            if j.get('Visible to Free Users?'): add(j['Company Name'],j['Job Title'],j['Job URL'],j['Workplace Type'],j['JD Summary'],j['Job Type'],direct=True)
    elif name=='Teamed for Learning':
        for a in s.select('a.job-card[href]'):
            parts=list(a.stripped_strings)
            add(txt(a,'.job-company-row'),txt(a,'.job-title'),a['href'],' '.join(parts[3:7]),' '.join(parts),next((x for x in parts if re.search('full.time|contract|part.time',x,re.I)),''),parts[-1])
    elif name=='EdSurge':
        for a in s.select('article.listing-item'):
            link=a.select_one('.listing-item__title a[href]')
            if link: add(txt(a,'[class*="--company"]'),link.text,link['href'],txt(a,'[class*="--location"]'),posted=txt(a,'.listing-item__additional--date-text'))
    elif name in ('ATD','EDUCAUSE'):
        for a in s.select('.job-card[data-job-id]'):
            title=txt(a,'.job-title')
            slug=re.sub('[^a-z0-9]+','-',title.lower()).strip('-')
            parts=list(a.stripped_strings)
            add(txt(a,'.company-name'),title,'/job/'+slug+'/'+a['data-job-id']+'/',parts[2] if len(parts)>2 else '',' '.join(parts))
    elif name=='Inside Higher Ed':
        for a in s.select('.lister__details'):
            link=a.select_one('h3 a[href]')
            if link: add(txt(a,'.lister__meta-item--recruiter'),link.text,link['href'],txt(a,'.lister__meta-item--location'),txt(a,'.lister__description'))
    elif name=='Tech Jobs for Good':
        for a in s.select('a.content[href^="/jobs/"]'):
            add(txt(a,'.company_name') or txt(a,'.company-name'),txt(a,'.job-title'),a['href'].split('?')[0],txt(a,'.location'),a.get_text(' ',strip=True))
    elif name=='Idealist':
        for a in s.select('a[href*="-job/"]'):
            add(txt(a,'h4'),txt(a,'h3'),a['href'],' '.join(list(a.stripped_strings)[2:4]),a.get_text(' ',strip=True))
    elif name=='Work for Good':
        for a in s.select('[class*="@container/card"]'):
            t=list(a.stripped_strings)
            add(txt(a,'p'),txt(a,'h3'),url,' '.join(t[6:10]),' '.join(t))
    elif name=='Foundation List':
        for a in s.select('.fl-blog-job-copy'):
            link=a.select_one('h3 a[href]')
            if link: add(txt(a,'.fl-blog-job-company'),link.text,link['href'],txt(a,'.fl-blog-job-location'))
    elif name=='Built In':
        for a in s.select('.job-bounded-responsive'):
            link=a.select_one('a[href*="/job/"]')
            if link: add(next(a.stripped_strings),txt(a,'h2'),link['href'],' '.join(list(a.stripped_strings)[4:8]),a.get_text(' ',strip=True))
    elif name=='HiringCafe':
        for j in state()['ssrHits']:
            v=j['v5_processed_job_data']
            if not j['is_expired']:add(v.get('company_name'),j['job_information']['title'],j['apply_url'],v.get('formatted_workplace_location'),v.get('requirements_summary'))
    elif name=='Remote Rocketship':
        for j in state()['initialJobOpenings']:
            if not j.get('dateDeleted'):add(j['company']['name'],j['roleTitle'],j['url'],'Remote '+(j['location'] or ''),j.get('twoLineJobDescriptionSummary'),j['employmentType'],direct=True)
    elif name=='Wellfound':
        for a in s.select('a[href^="/jobs/"]'):
            if not re.match('/jobs/[0-9]+-',a['href']):continue
            card=next((p for p in a.parents if p.select_one('a[href^="/company/"]')),None)
            if card: add(next((x.text for x in card.select('a[href^="/company/"]') if x.text.strip()),''),a.text,a['href'],a.parent.parent.get_text(' ',strip=True)[len(a.text):])
    elif name=='FlexJobs':
        for j in state()['jobsData']['jobs']['results']:
            add((j.get('company') or {}).get('name') or 'Employer withheld',j['title'],'/publicjobs/'+j['slug'],str(j.get('jobLocations') or ''),j['description'],posted=j.get('postedDate'),closing=j.get('expireOn'))
    elif name=='Welcome to the Jungle':
        for a in s.select('a[href*="/companies/"][href*="/jobs/"]'):
            add(a['href'].split('/companies/')[1].split('/')[0],a.text,a['href'])
    return rows

def enrich(name, rows):
    # Only request known listing paths, never an arbitrary employer or apply URL.
    prefix = {'EdSurge':'/job/', 'Teamed for Learning':'/job-v2/'}.get(name)
    if not prefix: return
    base = sources[name]
    for row in rows[:2]:
        target = urlsplit(row['url'])
        if target.netloc != urlsplit(base).netloc or not target.path.startswith(prefix): continue
        if not re.fullmatch(r'/[a-zA-Z0-9_/-]+', target.path): continue
        try:
            time.sleep(.4)
            status,end,body = fetch(urljoin(base,target.path))
            if status == 429: break
            if status != 200 or urlsplit(end).netloc != target.netloc: continue
            for item in parse('schema',end,body):
                if item['title'].casefold() == row['title'].casefold():
                    for key in ('description','posted','closing','employment'):
                        if item[key]: row[key] = item[key]
                    break
        except (ValueError, TypeError, subprocess.SubprocessError, OSError):
            continue

def run():
    def scan(item):
        name,url=item
        result=dict(company=name,expected=1+len(more.get(name,[])),read=0,rows=[],http=[],error='')
        for target in [url]+more.get(name,[]):
            try:
                status,end,html=fetch(target)
                result['http'].append(status)
                if status!=200 or '_Incapsula_Resource' in html:
                    result['error']='Blocked or unavailable' if status!=200 else 'Access challenge'
                    continue
                if name in render:
                    loaded=dynamic.get(name,{})
                    result['rendered']=loaded.get('status',0)
                    html=loaded.get('html') or html
                rows=parse(name,end,html)
                enrich(name,rows)
                if not rows: result['error']='No visible posting cards'
                else: result['read']+=1;result['rows'].extend(rows)
            except Exception as e: result['error']=type(e).__name__
        return result
    plans=[[n,sources[n],v] for n,v in render.items()]
    try:
        dynamic=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('render-boards.cjs'))],input=json.dumps(plans).encode(),timeout=145))
    except Exception as exc:
        print('Optional browser unavailable:',type(exc).__name__,file=sys.stderr)
        dynamic={}
    with concurrent.futures.ThreadPoolExecutor(5) as pool: return list(pool.map(scan,sources.items()))

if __name__=='__main__': print(json.dumps(run()))
