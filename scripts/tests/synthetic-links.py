"""Tiny synthetic keyed archives. No owner document needed."""
import plistlib as p
from pathlib import Path
import sys
import zlib

def encode(top, objects):
    return p.dumps(dict(zip(('$top','$objects','$version','$archiver'),(top,objects,100000,'NSKeyedArchiver'))),fmt=p.FMT_BINARY)

painted=('guardedIdentity','lateExit','missingIdentity','renamedSelf','ambiguousId','partition','partialOverlap','pairedChoice','brokenChoice','overwriteChoice','dualAnd','dualOr','dualConflict','statusOutput','directBit','outputClash','idleClash','invalidPaint','lostSource','cycleOutput','unknownDisplay')

def document(case):
    writer = case if case.startswith('own') else None
    dial = case == 'dial'
    choices = case if case in ('phases','compactPhases','sideSelection') else None
    selector = case=='workingSelector'
    linked = writer or dial or choices or selector or case in ('periodPair','periodMixed')
    mixed = case == 'periodMixed'
    if linked: case='periodFilter'
    objects=['$null']
    def add(value):
        objects.append(value)
        return p.UID(len(objects)-1)
    def cls(name,*rest):
        return add({'$classname':name,'$classes':[name,*rest,'NSObject']})
    seq=cls('NSArray')
    btn=cls('CWButton')
    edge=cls('Other' if case=='class' else 'CWLink')
    script=cls('script_data_threads_SJ','script_data_SJ')
    refs=[]
    for i,name in enumerate(['A','Changed' if case=='renamed' else 'B','Event','Before','After']):
        source='UNSUPPORTED EXAMPLE' if case=='unsupported' and i==1 else ''
        row=dict(m_primaryName=add(name),m_secondaryName=add('Group' if i>=3 else ''),m_codeButtonType=int(i>=3),m_actionType=0,
            m_hasCustomLeadTime=i==2,m_customLeadTime=5.,m_hasLagTime=False,m_lagTime=1.,m_lagTimeIsReactive=True,
            m_blockLabels=i==2,m_applyLabelBeforeDeactivations=i==3,m_scriptData=add({'$class':script,'script_code':add(source),'script_regular_expression':case=='regex'}))
        row['$class']=btn
        if i<3:
            k=add('abc'[i])
            row['m_hotkey']=add({'m_keyEvent':add(dict(NSKeys=k,NSUnmodKeys=k,NSKeyCode=[0,11,8][i],NSModifierFlags=0))})
        refs.append(add(row))
    links=[(0,1,0),(2,0,2),(2,1,1),(2,3,1),(2,4,1)]
    if case in painted or case in ('compound','ambiguous','missingState','collide','noTitle','selfCycle','compoundDelay','delay','badDelay','rules','badRules','conflict','retitled'):
        def setbutton(index,source,**kw):
            b=objects[refs[index].data]
            b.update(m_identifier=add('code'+str(index)),**kw)
            objects[b['m_scriptData'].data]['script_code']=add(source)
        setbutton(0,'')
        setbutton(1,'')
        if case in painted:
            event = """$old = BUTTON #"code0" STATE
$prefix = "Last " + BUTTON NAME #"code0"
IF ($old=1, SHOW $prefix + "!", SHOW "Ready " + $BUTTON_ID)
IF ($old=1, OUTPUT COLOR (0,100,0))
IF (NOT ($old=1), OUTPUT COLOR (0,0,100))
TEXT COLOR (100,0,0)"""
            if case in ('guardedIdentity','lateExit','missingIdentity','renamedSelf','ambiguousId'):
                lines = ['$key=CODE ID "A"', '$value=$THIS_BUTTON+" "+$BUTTON_ID+" "+$key',
                         'IF (BUTTON #"code0" STATE=0, EXIT)', 'SHOW $value']
                if case=='lateExit': lines[-2:]=reversed(lines[-2:])
                if case=='missingIdentity': lines[0]='$key=CODE ID "Missing"'
                if case=='renamedSelf': lines.append('RENAME $value')
                if case=='ambiguousId': objects[refs[4].data]['m_primaryName']=add('A')
                event='\n'.join(lines)
            if case.startswith('dual'):
                condition = 'AND' if case=='dualAnd' else 'OR'
                event=f'IF (BUTTON #"code0" STATE=1 {condition} BUTTON #"code1" STATE=0, SHOW "Yes", SHOW "No")'
                if case=='dualConflict': event+='\nIF (BUTTON #"code1" STATE=1,SHOW "Bad")'
            if case=='directBit': event='SHOW BUTTON "A" STATE'
            if case=='outputClash': event+='\nSHOW "Second"'
            if case=='idleClash': event+='\nIF ($old=0,OUTPUT COLOR (0,0,100))'
            if case=='invalidPaint': event+='\nOUTPUT COLOR (200,0,0)'
            if case=='lostSource': event=event.replace('code0','other')
            if case=='unknownDisplay': event+='\nUNSUPPORTED'
            if case=='cycleOutput':
                event='SHOW BUTTON #"code0" STATE'
                setbutton(0,'SHOW BUTTON #"code2" STATE')
            if case in ('partition','partialOverlap'):
                event = """IF (BUTTON #"code0" STATE=1 OR BUTTON #"code1" STATE=1, SHOW "Active")
IF (BUTTON #"code0" STATE=0 AND BUTTON #"code1" STATE=0, SHOW "Idle")"""
                if case=='partialOverlap': event=event.replace(' AND ',' OR ')
            setbutton(2,event)
            setbutton(3,"""$flag=BUTTON #"code0" STATE
SHOW $flag
IF ($flag=1, RENAME "Previous", RENAME "No phase")
RENAME GROUP "Source" """)
            setbutton(4,'SHOW "Next"')
            if case.endswith('Choice'):
                label = """$prev = BUTTON #"code0" STATE
$selected = ""
IF ($prev = 1 AND NOT (BUTTON #"code1" STATE=1), $selected = #"code0" + " end", $selected = "Idle")
RENAME $selected
SHOW $selected
RENAME GROUP "Phase" """
                if case=='brokenChoice': label=label.replace('"Idle"','#"missing"')
                if case=='overwriteChoice': label+='\nRENAME "Conflicting"'
                setbutton(3,label)
        elif case in ('compound','ambiguous','missingState','collide','noTitle','selfCycle'):
            setbutton(2,'')
            if case in ('noTitle','selfCycle'):
                key='code1' if case=='selfCycle' else 'code2'
                setbutton(1,f'IF (BUTTON #"{key}" STATE=1, RENAME "Current")')
            source = """$old = BUTTON #'code0' STATE
IF (($old=1 OR BUTTON "B" STATE=1) AND NOT (BUTTON #"code2" STATE=1), RENAME #"code0", RENAME "Fallback")
RENAME GROUP 'Origin'"""
            if case in ('noTitle','selfCycle'):
                source=source.replace('BUTTON "B" STATE=1','BUTTON #"code1" STATE=0')
                setbutton(4,'')
                links=[(2,3,1),(2,0,2)]
            if case == 'ambiguous': objects[refs[4].data]['m_primaryName']=add('B')
            if case == 'missingState': source = source.replace('"B"', '"Missing"')
            if case == 'collide': source += '\nRENAME GROUP "Other"'
            setbutton(3,source)
            if case not in ('noTitle','selfCycle'):
                setbutton(4,'$destination=BUTTON NAME "code1"\nRENAME $destination\nRENAME GROUP "Destination"')
        elif case in ('compoundDelay','delay','badDelay'):
            setbutton(2,'IF (BUTTON #"code0" STATE = 1, RENAME $unknown)' if case=='badDelay' else '$n = "Attack"\nIF (BUTTON #"code0" STATE = 1, RENAME $n)')
            if case=='compoundDelay':
                setbutton(2,'$down=BUTTON #"code0" STATE\nIF (($down=1 AND NOT (BUTTON "B" STATE=1)), RENAME "Timed")')
            setbutton(3,'',m_applyLabelBeforeDeactivations=False)
            setbutton(4,'// release\nPUSH BUTTON UP WITH DELAY 3',m_codeButtonType=3,m_actionType=1)
            objects[refs[0].data].update(m_hasLagTime=True,m_lagTime=5.)
            links=[(3,4,1),(4,2,1)]
        else:
            setbutton(4,'',m_codeButtonType=2,m_secondaryName=add(''),m_primaryName=add('New' if case=='retitled' else 'Old'))
            command='$source = BUTTON NAME #"code4"\n$name = "Phase " + #"code4" + "!"\nRENAME $name\nIF (BUTTON #"code0" STATE = 1 OR BUTTON #"code1" STATE = 1, MOVE BUTTON FRONT, MOVE BUTTON BACK)'
            if case=='badRules': command+='\nIF (BUTTON #"code0" STATE = 0, UNKNOWN)'
            setbutton(2,command,m_blockLabels=False,m_blockLabelsUnlessLastDown=True)
            setbutton(3,'$a = "First"\n$b = "Second"\nIF (BUTTON #"code0" STATE = 1, RENAME $a)\nIF (BUTTON #"code1" STATE = 1, RENAME $b)',m_applyLabelBeforeDeactivations=False)
            links=[(2,3,1)]
            if case!='conflict':links.append((0,1,0))
    if case=='negated':
        objects[refs[0].data]['m_identifier']=add('origin')
        row=objects[refs[3].data]
        row['m_primaryName']=add('Original')
        objects[row['m_scriptData'].data]['script_code']=add('$yes = "Before"\n$no = "Wrong"\nIF (NOT (BUTTON #"origin" STATE = 0), RENAME $yes, RENAME $no)')
    if case=='direction':
        links=[(2,0,2),(2,1,1)]
    if case=='relay':
        row=objects[refs[1].data]
        row.update(m_codeButtonType=3,m_actionType=1)
        links=[(2,1,1),(1,0,2)]
    if case=='collision':
        objects[refs[1].data]['m_hotkey']=objects[refs[0].data]['m_hotkey']
    links+=dict(cycle=[(1,2,1)],duplicate=[(0,1,0)],unknown=[(0,2,4)],self=[(1,1,1)],reversed=[(0,3,2)]).get(case,[])
    grouped=case.startswith('group')
    if grouped:
        refs.append(add({**objects[refs[0].data],'m_primaryName':add('Peer')}))
        del objects[refs[5].data]['m_hotkey']
        for i,r in enumerate(refs):
            row=objects[r.data]
            row.update(m_secondaryName=add('Scope'),m_applyLabelBeforeDeactivations=False,
                       m_showLiveTranscription=False,m_showLiveTranscriptionOnActivation=True,
                       m_hasLagTime=i==2, m_lagTime=4.,m_blockLabels=False)
        links=[(0,5,0),(0,3,0),(5,3,0),(3,1,1),(2,0,2),(2,1,2),(2,5,2),(2,3,2)]
        if case=='groupBlocked':
            for i in (0,5):objects[refs[i].data]['m_blockLabels']=True
        if case=='groupPair':
            links.extend([(0,4,0),(5,4,0),(4,1,1),(2,4,2),(4,3,0)])
        if case=='groupIncomplete': links.remove((2,1,2))
        if case=='groupMismatch':objects[refs[5].data]['m_secondaryName']=add('Other')
        if case=='groupRole':objects[refs[5].data]['m_codeButtonType']=3
        if case=='groupScript':objects[objects[refs[3].data]['m_scriptData'].data]['script_code']=add('UNKNOWN')
        if case=='groupSwap': links=[(a,t,3-k if k else 0)for a,t,k in links]
        if case=='groupReverse': links.append((1,2,1))
        if case=='groupExtra':objects[refs[3].data]['chart']=add({})
        if case=='groupNoPair': links.remove((0,5,0))
        if case=='groupContradiction':links.extend([(4,0,1),(4,5,1)])
    if case in ('shares','displays','badFrame','preview','ranges','twoSets','namedSets','periods','joinedPeriods','eitherPeriod','missingPeriod','codeFirst','codeLast','unboundPeriods','dualPalette','periodFilter'):
        links=[]
        def display(name, identifier, code, fill=None):
            row=dict(m_primaryName=add(name),m_secondaryName=add(''),m_codeButtonType=2,
                     m_identifier=add(identifier), m_actionType=0)
            row['$class']=btn
            row['m_scriptData']=add({'$class':script,'script_code':add(code),
                                     'script_regular_expression':False})
            if fill:
                row['m_backgroundColor.cw']=add({'NS.keys':[add(k) for k in 'rgba'],
                                                'NS.objects':[add(n) for n in fill]})
            refs.append(add(row))
        objects[refs[0].data]['m_identifier']=add('source')
        display('Phase','watch', '$v="Yes"\nIF (BUTTON #"source" STATE = 1, ADD LABEL "Phase":$v WITH ID "on")')
        for name, key, var in [('First','left','a'),('Second','right','b')]:
            display(name,key,'$a=LENGTH INSTANCES WHERE ROW = #"left"\n$b=LENGTH INSTANCES WHERE ROW = #"right"\n$t=$a+$b\n$f=$'+var+'/$t\n$r=ROUND($f*100,0)\nSHOW $r')
        display('Duration','seconds','$t = LENGTH INSTANCES WHERE ROW = "First"\nSHOW DECIMAL($t,2)')
        objects[refs[-1].data]['m_showOutput']=True
        display('Sun','lit','',(1.,0.,0.,1.))
        display('Summary','graph','$a="Won" where row="Set"\nCHART(count $a,"Won",color #"lit",$a)')
        display('Sky','dim','',(0.,0.,1.,1.))
        for title in ('59','61'):
            display(title,'cell'+title,'$n=NUMBER($this_button)\n$m=$n+1\n$p=@"left"\n$q=@"right"\nIF($m <= $p, BUTTON COLOR #"lit", BUTTON COLOR #"dim")')
    if case=='shares':
        display('Missing timeline','missing','IF ("Backup" NOT OPEN, SHOW "Check list")')
        for key, part in [('start','Early'),('finish','Late'),('whole','')]:
            filter_text = f' AND "{part}"' if part else ''
            measures = [f'${var}=LENGTH INSTANCES{filter_text} WHERE ROW="{row}"'
                        for var,row in [('one','A'), ('two','B')]]
            base = measures + ['$sum=$one+$two','$x=$one/$sum*100','$xx=ROUND($x,1)']
            display(key, key, '\n'.join(base+['SHOW $xx+" %"']))
            objects[refs[-1].data]['m_showOutput']=True
            plot = base+['$y=$two/$sum*100','$yy=ROUND($y,1)',
                         'CHART($xx,"One",COLOR #"lit")','CHART($yy,"Two",COLOR #"dim")']
            display(key+' chart',key+'Graph','\n'.join(plot))
            objects[refs[-1].data].update(m_codeButtonType=4,m_showOutput=True)
    if case in ('periods','joinedPeriods','eitherPeriod','missingPeriod','codeFirst','codeLast','unboundPeriods','dualPalette','periodFilter'):
        lines=[]
        for key,name in [('p1','Early'),('p2','Late')]:
            idle = 'BUTTON COLOR #"dim"\n' if case in ('dualPalette','periodFilter') else ''
            display(name,key,idle+"$mine=($THIS_BUTTON)\nIF(BUTTON $mine STATE=1, BUTTON COLOR #'lit')")
            objects[refs[-1].data].update(m_codeButtonType=3,m_actionType=1)
            lines.append(f'${key}="{name}"')
        for key in ('p1','p2'):
            lines.append(f'IF(BUTTON #"{key}" STATE=1, ADD LABEL "Stage":${key} WITH ID "slot{key}")')
        if case!='periods':
            # A conjunctive read precedes the independent switch witnesses.
            # The negative case has the same palette, but no p1 witness.
            if case=='unboundPeriods':
                lines=[line for line in lines if 'p1' not in line]
            lines[:0]=['$hit="Match"', '$active=BUTTON #"source" STATE',
                       'IF(NOT (BUTTON #"p1" STATE=0) AND $active=1, ADD LABEL "Detail":$hit WITH ID "match")']
        if case in ('eitherPeriod','missingPeriod','codeFirst','codeLast'):
            lines[2]='IF($active=1 AND (BUTTON #"p1" STATE=1 OR BUTTON #"p2" STATE=1), ADD LABEL "Detail":$hit WITH ID "match")'
            if case in ('codeFirst','codeLast'):
                objects[refs[1].data]['m_identifier']=add('second')
                inputs=['BUTTON #"second" STATE=1','BUTTON #"p1" STATE=1']
                if case=='codeLast':
                    inputs.reverse()
                lines[2]='IF($active=1 AND ('+' OR '.join(inputs)+'), ADD LABEL "Detail":$hit WITH ID "match")'
            if case=='missingPeriod':
                lines.pop()
        display('Watch clock','stage','\n'.join(lines))
    if case=='periodFilter':
        display('Slice','slice',"""$take = ""
if (button #'p1' state = 1, $take = #'p1')
if (button #'p2' state = 1, $take = #'p2')
rename $take
show $take
show count $take where row = #"source" """)
        objects[refs[-1].data].update(m_codeButtonType=3,m_actionType=0)
        display('Player','rawSeries','$set = instances where row = “A”\nCHART (count $set, “A, primary”, color (100,0,0), $set)')
        objects[refs[-1].data].update(m_codeButtonType=4)
    if case in ('preview','ranges','twoSets','namedSets'):
        def action(title, identifier, source, slot):
            display(title,identifier,source)
            objects[refs[-1].data].update(m_codeButtonType=3,m_actionType=slot)
        action('Summary','paired','$x = "Won" where row = "A"\nshow count $x\nshow $x',0)
        action('Won','result1','',1)
        action('Lost','result2','',1)
        action('Choice','result',"""$a = ""
if (button #'result1' state = 1, $a = #'result1')
if (button #'result2' state = 1, $a = #'result2')
rename $a
show $a
show count $a where row = #"source" """,0)
        if case=='namedSets':
            row='$row = BUTTON NAME "source"\n'
            selection='"Phase":"Attack" AND "Result":"Won" WHERE ROW=$row'
            display('Total','readCount',row+'$n=COUNT '+selection+'\nSHOW $n')
            action('Watch','review',row+'$set='+selection+'\nSHOW COUNT $set\nSHOW $set',0)
            display('Breakdown','series',row+'$w='+selection+'\n$l='+selection.replace('Won','Lost')+
                    '\nCHART (count $l,"Lost",color (0,0,100),$l)\nCHART (count $w,"Won",color (0,100,0),$w)')
            objects[refs[-1].data].update(m_codeButtonType=4)
        if case=='twoSets':
            phase='"Period":"Second" AND "Phase":"Attack" where row="A"'
            event='"Zone":"Wide, right" AND "Result":"Won" where row="B"'
            for operation in ('OVERLAP','UNIQUE'):
                args = (phase,event) if operation=='OVERLAP' else (event,phase)
                query=f'$s={operation}({args[0]}, {args[1]})'
                query+='\nshow $s where row="B"\n$n=count $s where row="B"\nshow $n'
                action(operation,operation.lower(),query,0)
        if case=='ranges':
            for key,expression in [
                ('filteredValue','$s=INSTANCES WHERE ROW="A" AND START TIME>1 LIMIT 1\n$n=NUMBER($s)\nSHOW $n'),
                ('occurrences','$s="Won" WHERE ROW="A"\nSHOW NUMBER COUNT($s,"Points")'),
                ('recentTime','$s=INSTANCES WHERE ROW="A" LIMIT -1,1\n$t=LENGTH $s\nSHOW $t'),
                ('recentCount','SHOW COUNT INSTANCES WHERE ROW="A" AND START TIME>1 LIMIT 2'),
                ('wonIndex','SHOW INDEX OF "Won" IN INSTANCES WHERE ROW="A"'),
                ('interval','$t=LENGTH INSTANCE[-1]\nSHOW $t')]:
                display(key,key,expression)
                objects[refs[-1].data].update(m_showOutput=True)
            display('Caption','caption','$n=COUNT INSTANCES WHERE ROW="A"\nSHOW STRING($n)+" 場面"')
            objects[refs[-1].data].update(m_showOutput=True)
            display('Converted','converted','SHOW NUMBER("-5")+8')
            objects[refs[-1].data].update(m_showOutput=True)
            display('Digits','digits','SHOW STRING(3+2)+"2"')
            objects[refs[-1].data].update(m_showOutput=True)
            for operation in ('OVERLAP','UNIQUE'):
                query=f'$s={operation}(instances where row="A", instances where row="B")'
                query+='\nshow $s where row="B"\n$n=count $s where row="B"\nshow $n'
                action(operation,operation.lower(),query,0)
            query='$s=instances where row="B" limit 1,1\nshow count $s'
            action('Total','countOnly',query,0)
            action('Target','bounded',query+'\nshow $s',0)
            for key, predicate in [('nthView','row=3'),('exceptView','row!="A"')]:
                action(key,key,'$s=instances where '+predicate+' and start time>3 limit -2,1\nshow count $s\nshow $s',0)
            action('By ID','aliasMovie','$row=BUTTON NAME "source"\n$s=instances where row!=$row and start time>3 limit -2,1\nshow count $s\nshow $s',0)
            action('Switch','slot',query+'\nshow $s',1)
            action('Previous','previous',query.replace('1,1','-2,-2')+'\nshow $s',0)
            action('End','lastPair',query.replace('1,1','1,-1')+'\nshow $s',0)
            fence = """$a=end "Switch" where row="Gate" limit -1,1
$z=$a+0.2
$result=("Go" or "Hold") where row!="Review" and start time > $a and end time < $z
show count $result
show $result"""
            action('After','after',fence,0)
            action('Other','afterSwitch',fence,1)
            clock = '$v=length instances where row="A"\n'
            rounded = clock+'show round($v,2)'
            footage = rounded+'\nshow instances where row="A"'
            for key, body, slot in [
                ('timer',clock+'show timer($v,0)',0),
                ('rawTime','show length instances where row="A"',0),
                ('rounded',rounded,0),
                ('durationFilm',footage,0),
                ('toggleDuration',footage,1),
                ('swapped',rounded+'\nshow instances where row="B"',0),
                ('endFilm',footage.replace('length instances','end instances'),0),
            ]:
                action('Clock '+key,key,body,slot)
                objects[refs[-1].data]['m_showOutput']=True
            display('After','rangeGate','SHOW COUNT INSTANCES WHERE RANGE > 2')
            objects[refs[-1].data]['m_showOutput']=True
            display('Labels','tailLabels','SHOW COUNT LABELS IN INSTANCES WHERE ROW="B" LIMIT -2,-2')
        display('Grid','bounds','')
        objects[refs[-1].data].update(m_codeButtonType=4,chart=add(dict(
            type=5,heatMapOrigin=7,heatMapField=6,heatMapPointShape=0,
            heatMapXMin=0.,heatMapXMax=70.,heatMapYMin=0.,heatMapYMax=45.,
            heatMapRows=6,heatMapColumns=7,heatMapFieldIsPortrait=False)))
        objects[refs[1].data]['chart']=add(dict(type=5,heatMapFieldIsPortrait=True))
        objects[refs[2].data]['chart']=add(dict(type=True))
        for ref in refs:
            objects[ref.data].update(m_autoloadRenames=False,m_autoloadRenamesURL=add({}),
                m_showLiveTranscription=False,m_showLiveTranscriptionOnActivation=True,
                m_instanceSharingEnabled=False)
    if case=='output':
        objects[refs[0].data].update(m_showOutput=False, m_defaultOutput=add(''))
        label=objects[refs[3].data]
        label.update(m_showTitle=False,m_showOutput=True,m_defaultOutput=add('Zone 名'))
        label['m_outputStringAttributes.cw']=add({'NS.keys':[add('NSUnderline')],
                                                 'NS.objects':[add(1)]})
    if case=='badOutput':
        objects[refs[0].data].update(m_showOutput=1,m_defaultOutput=add(3))
        objects[refs[1].data].update(m_defaultOutput=add('X'*4097))
    if linked:
        links=[(0,1,0)]
        if mixed: links.append((2,0,2))
        if choices=='compactPhases': objects[refs[0].data]['m_blockLabelsUnlessLastDown']=True
        objects[refs[1].data]['m_identifier']=add('second')
        display('Other interval','watch2','$v="Other " + BUTTON NAME "second"\nIF (BUTTON #"second" STATE = 1, ADD LABEL "Phase":$v WITH ID "off")')
        parts = ['$x=#"source"', '$y=BUTTON NAME "second"',
                 '$a=LENGTH INSTANCES AND "Early" WHERE ROW=$x',
                 '$b=LENGTH INSTANCES AND "Early" WHERE ROW=$y',
                 '$t=$a+$b', '$pct=$a/$t*100', '$pct=ROUND($pct,1)']
        display('Share','portion','\n'.join(parts + ['SHOW $pct+"%"']))
        objects[refs[-1].data]['m_showOutput']=True
        display('Shares','fractions','\n'.join(parts + ['$q=$b/$t*100','$q=ROUND($q,1)',
                'CHART($pct,"One",COLOR #"lit")','CHART($q,"Two",COLOR #"dim")']))
        objects[refs[-1].data].update(m_codeButtonType=4,m_showOutput=True)
    if choices or selector:
        def tag(slot, key, keycode, body):
            display('Waiting',slot,body)
            row=objects[refs[-1].data]
            k=add(key)
            row.update(m_codeButtonType=1,m_secondaryName=add('Original'),
                m_hotkey=add({'m_keyEvent':add(dict(NSKeys=k,NSUnmodKeys=k,NSKeyCode=keycode,NSModifierFlags=0))}),
                m_hasCustomLeadTime=False,m_customLeadTime=0.,m_hasLagTime=False,m_lagTime=1.,
                m_lagTimeIsReactive=True,m_blockLabels=False,m_applyLabelBeforeDeactivations=False)
    if selector:
        tag('decision','j',38,
            '$s=BUTTON #"source" STATE\n'
            'IF(($s=1 AND BUTTON #"p1" STATE=1) OR (BUTTON #"source" STATE=0 AND BUTTON #"p2" STATE=1),'
            'RENAME "Matched")')
    if choices:
        display('Wide','sector','')
        display('Current','phaseName',
            '$m=COUNT "Open" WHERE ROW="Boundary"\n$n=COUNT "Close" WHERE ROW="Boundary"\n'
            '$x=BUTTON NAME "source" + " " + $m\n$y=BUTTON NAME "second" + " " + $n\n'
            'IF(BUTTON #"source" STATE=1,RENAME $x)\nIF(BUTTON #"second" STATE=1,RENAME $y)')
        tail = ('$all=COUNT INSTANCES WHERE ROW="Boundary"\n'
                '$tmp=$header + " " + $all\n$header=BUTTON NAME "phaseName"\n' if choices=='phases' else '')
        tag('numbered','g',5,
            '$where=BUTTON NAME "sector"\n$cut=START INSTANCES WHERE ROW="Boundary" LIMIT -1,1\n'
            '$how=COUNT INSTANCES WHERE ROW="Samples" AND START TIME >= $cut\n'
            '$seq=$how + 1\n$value=$seq + ". " + $where\n$header=BUTTON NAME "phaseName"\n'
            +tail+'RENAME $value\nRENAME GROUP $header')
        tag('picked','j',38,
            'IF(BUTTON #"p1" STATE=1,RENAME GROUP "Opening")\n'
            'IF(BUTTON #"p1" STATE=1,RENAME "Win")\n'
            'IF(BUTTON #"p2" STATE=1,RENAME GROUP "Closing")\n'
            'IF(BUTTON #"p2" STATE=1,RENAME "Loss")')
        tag('groupOnly','k',40,'IF(BUTTON #"p1" STATE=1,RENAME GROUP "Start")')
        tag('mirror','u',32,'RENAME #"source"')
        tag('side','h',4,
            'IF(BUTTON #"source" STATE=1 OR BUTTON #"second" STATE=1, BUTTON OPACITY 100, BUTTON OPACITY 35)\n'
            'IF(BUTTON #"source" STATE=1, RENAME GROUP BUTTON NAME "source")\n'
            'IF(BUTTON #"source" STATE=1, RENAME "Entry")\n'
            'IF(BUTTON #"second" STATE=1, RENAME GROUP #"second")\n'
            'IF(BUTTON #"second" STATE=1, RENAME "Exit")')
        tag('together','l',37,
            '$side=BUTTON #"source" STATE\n'
            'IF($side=1 AND (BUTTON #"p1" STATE=1 OR BUTTON #"p2" STATE=1), RENAME GROUP "Joint")\n'
            'IF($side=1 AND (BUTTON #"p1" STATE=1 OR BUTTON #"p2" STATE=1), RENAME #"source" + " phase")')
        tag('visualOnly','z',6,
            'IF(BUTTON #"p1" STATE=1, BUTTON OPACITY 100, BUTTON OPACITY 25)\n'
            'IF(BUTTON #"source" STATE=1, RENAME "Unsafe")')
        tag('bypass','x',7,
            'IF(BUTTON #"source" STATE=1 OR BUTTON #"p1" STATE=1, RENAME "Unsafe")')
        tag('unmatched','v',9,
            'IF(BUTTON #"source" STATE=1, RENAME GROUP "Partial")\nIF(BUTTON #"p1" STATE=1, RENAME "Unknown")')
        tag('unknownSide','w',13,
            'IF(BUTTON #"source" STATE=1, RENAME "Unsafe")\nIF(BUTTON #"absent" STATE=1, RENAME "Other")')
        for slot, body in [('sideLight','SHOW BUTTON #"source" STATE'),
                ('periodLight','$held=BUTTON #"p1" STATE\nSHOW $held'),
                ('missingLight','SHOW BUTTON #"absent" STATE')]:
            display('Readout',slot,body)
            objects[refs[-1].data]['m_showOutput']=True
        if choices=='sideSelection':
            # No independent Toggle observer. Only the exclusive codes can be read.
            for r in refs:
                data=objects[objects[r.data]['m_scriptData'].data]
                if 'ADD LABEL' in objects[data['script_code'].data]: data['script_code']=add('')
    if dial:
        # Keep only the exclusive pair; this display has no label writer.
        refs=refs[:2]
        for center in (59,60,61):
            display(str(center),'slice'+str(center),
                    '$index=NUMBER($THIS_BUTTON)\n$lo=$index-0.5\n$hi=$index+0.5\n$raw=@"mix"\n'
                    'IF($raw >= $lo AND $raw < $hi, BUTTON OPACITY 100, BUTTON OPACITY 0)')
            art={'width':add(2),'height':add(2),'data':add({'NS.data':zlib.compress(bytes([center,130,230,255]*4))})}
            objects[refs[-1].data]['m_backgroundCGImage']=add({'NS.keys':[add(k) for k in art],'NS.objects':list(art.values())})
        display('Comparison','mix','$x=@"north"\n$y=@"south"\n$both=$x+$y\n$p=$x/$both*100\nSHOW $p')
        display('Remainder','south','$v=100-@"north"\nSHOW $v\n$v=ROUND($v,1)\n$v=$v+"%"\nRENAME $v')
        display('Share first','north','$x=#"source"\n$y=#"second"\n$one=LENGTH INSTANCES WHERE ROW=$x\n'
                '$two=LENGTH INSTANCES WHERE ROW=$y\n$t=$one+$two\n$r=$one/$t*100\n'
                'SHOW $r\n$r=ROUND($r,1)\n$r=$r+"%"\nRENAME $r')
    if writer:
        if writer!='ownOpen': links.extend([(0,2,0),(2,1,0)])
        if writer=='ownLag': objects[refs[0].data].update(m_hasLagTime=True,m_lagTime=3.)
        for i,key in enumerate(['source','second','unit']):
            button=objects[refs[i].data]
            button['m_identifier']=add(key)
            script=objects[button['m_scriptData'].data]
            target='second' if writer=='ownBroken' and not i else key
            track='match' if writer=='ownCollision' and not i else 'own'+str(i)
            script['script_code']=add(f'$who="Unit {i}"\nIF(BUTTON #"{target}" STATE=1, ADD LABEL "Participant":$who WITH ID "{track}")')
            if writer in ('ownFeedback','ownUnknown'):
                color='lit' if writer=='ownFeedback' else 'missing'
                script['script_code']=add(objects[script['script_code'].data]+f'\nIF(BUTTON #"{target}" STATE=1, SHOW $who)\nIF(BUTTON #"{target}" STATE=1, BUTTON COLOR #"{color}")')
        if writer=='ownReorder':
            for ref in refs:
                button=objects[ref.data]
                name=objects[button['m_primaryName'].data]
                if name not in ('Shares','Slice'): continue
                script=objects[button['m_scriptData'].data]
                text=objects[script['script_code'].data]
                if name=='Shares':
                    text=text.replace('$t=$a+$b','$t=$b+$a')
                    parts=text.splitlines()
                    parts[-2:]=reversed(parts[-2:])
                    text='\n'.join(parts)
                else:
                    text='$side=BUTTON NAME "source"\n'+text.replace('#"source"','$side').replace("= #'p2'","= BUTTON NAME 'p2'")
                script['script_code']=add(text)
    data=[add({'$class':edge,'m_type':add(k),'m_fromButton':refs[a],'m_toButton':refs[b]}) for a,b,k in links]
    if case=='extra':objects[data[-1].data]['m_unknown']=False
    def group(items):return add({'$class':seq,'NS.objects':items})
    top=dict(m_codeButtons=group(refs),m_codeButtonLinks=group(data),m_defaultLeadTime=0.,m_documentVersion=add('1.0.2' if case=='version' else '1.0.1'),
        m_backgroundColor=add({}),m_backgroundImageFillType=1,m_isReadOnly=False,m_linkVisibilityMode=0,m_mergeInstancesDuringCoding=False,m_rememberedWindowFrame=add({}),m_showIPadGuides=False,m_windowOpacity=1.)
    if grouped:
        del top['m_documentVersion']
        if case=='groupVersion':top['m_documentVersion']=0
    if case in ('shares','displays','badFrame','preview','ranges','twoSets','namedSets','periods','joinedPeriods','eitherPeriod','missingPeriod','codeFirst','codeLast','unboundPeriods','dualPalette','periodFilter'):
        del top['m_backgroundColor']
        top['m_rememberedWindowFrame']=add({
            'NS.keys':[add(k) for k in ('Width','Y','X','Height')],
            'NS.objects':[add(n) for n in (320.,4.,-8.,-1. if case=='badFrame' else 120.)]})
    if linked:
        top['m_backgroundColor']=add({'NS.keys':[add(k) for k in 'rgba'],
                                     'NS.objects':[add(n) for n in (1.,1.,1.,1.)]})
    raw=encode(top,objects)
    objects=['$null']
    root=add({"a8p73;'mfv;":False,"973rbp[ag":add(zlib.compress(raw) if case=='compressed' or grouped else raw),"=[as.]f.g":add(bytes(16)),"$class":cls('other' if case=='wrapper' else 'x38101746')})
    return encode(dict(root=root),objects)

folder=Path(sys.argv[1])
(folder/'dial').write_bytes(document('dial'))
for label in [*painted, 'workingSelector','phases','compactPhases','sideSelection','ownGroup','ownBroken','ownOpen','ownCollision','ownReorder','ownFeedback','ownUnknown','ownLag', 'periodPair','periodMixed', *'compound ambiguous missingState collide noTitle selfCycle periodFilter shares twoSets ranges dualPalette joinedPeriods eitherPeriod missingPeriod codeFirst codeLast unboundPeriods periods preview namedSets output badOutput displays badFrame negated group groupBlocked groupPair groupIncomplete groupVersion groupSwap groupNoPair groupExtra groupMismatch groupRole groupScript groupReverse groupContradiction compoundDelay delay badDelay rules badRules conflict retitled normal direction collision relay renamed version unknown wrapper class duplicate regex extra self reversed compressed cycle unsupported'.split()]:
    (folder/label).write_bytes(document(label))
(folder/'json').write_bytes(b'{"version":4}')
