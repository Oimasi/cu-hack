"""Two columns of classroom desks with implicit seats, in 10 cm cells."""

import geometry
import meeting


def best(apt, photo):
    if apt.get('walls'):
        return None
    try:
        sizes = geometry._furniture(apt)
        layout, _ = geometry._apartment_layout(apt, 'base', {})
    except geometry._Invalid:
        return None
    teachers, desks = [], []
    for f in apt['furniture']:
        name = f.get('name')
        if name == 'Стол преподавателя':
            teachers.append(f['id'])
        elif name in ('Учебный стол на 2 места', 'Учебный стол на 3 места'):
            desks.append(f['id'])
        else:
            return None
    if len(teachers) != 1 or not desks:
        return None
    if any(w < 6 or h < 4 for w, h, _ in sizes.values()):
        return None
    room, _ = layout.rooms[0]
    left, bottom, right, top = meeting._bounds(room, layout.stride)
    width, height = right-left, top-bottom
    if len(layout.rooms) != 1 or room.bit_count() != width*height:
        return None
    doors = meeting._door_space(apt, {}, layout.stride)
    teacher = teachers[0]
    tw, th, _ = sizes[teacher]
    rows = (len(desks)+1)//2
    span = max(sizes[k][0] for k in desks)
    pitch = max(sizes[k][1] for k in desks) + 6
    targets = {p['id']: p for p in (photo.values() if isinstance(photo, dict) else photo or [])
               if isinstance(p, dict) and isinstance(p.get('id'), str)}
    if targets.keys() == sizes.keys() and all(all(type(p.get(k)) is int for k in ('x','y','angle'))
                                              for p in targets.values()):
        plan = dict(items=[{k:p[k] for k in ('id','x','y','angle')} for p in targets.values()])
        report = geometry.validate(apt, 'base', plan)
        if report['valid']:
            # Validate the model's actual rows with seated people before trying a new layout.
            expanded = dict(apt, furniture=[dict(f, size=[f['size'][0], f['size'][1]+60]) for f in apt['furniture']])
            blocks = [dict(p, x=p['x']-60*(p['angle']==90), y=p['y']-60*(p['angle']==180)) for p in plan['items']]
            if (geometry.validate(expanded, 'base', dict(items=blocks))['valid'] and
                    meeting.clear_doors(expanded, blocks, {f['id']:f for f in expanded['furniture']})):
                return plan, report
    angles = sorted((0, 180, 270, 90), key=lambda a: -sum(
        targets.get(k, {}).get('angle') == a for k in desks))
    for angle in angles:
        transpose = angle % 180 != 0
        across, length = (height, width) if transpose else (width, height)
        margin = min(12, (across-2*max(span, tw)-12)//2)
        spare = length - (6+th+8+rows*pitch)
        if margin < 6 or spare < 0:
            continue
        # Local +Y points from the teacher to the last row. Reserve seats before rotation.
        for side in (0, 1):
            for rear in dict.fromkeys((min(10, spare//2), min(10, spare), 0)):
                blocks = [(teacher, side, 0)]
                for i, key in enumerate(desks):
                    row, col = divmod(i, 2)
                    y = 6+th+8 + row*pitch + (spare-rear)*(row+1)//rows
                    blocks.append((key, col, y))
                items = []
                for key, col, y in blocks:
                    w, h, _ = sizes[key]
                    x = across-margin-w if col else margin
                    if angle in (180, 90):
                        y = length-y-h-6
                    facing = (angle+180)%360 if key == teacher else angle
                    a, b, u, v = (y, x, h+6, w) if transpose else (x, y, w, h+6)
                    mask = geometry._rectangle(layout.stride, u, v) << (left+a+(bottom+b)*layout.stride)
                    if mask & doors:
                        break
                    if facing in (180, 90):
                        y += 6
                    a, b = (y, x) if transpose else (x, y)
                    items.append(dict(id=key, x=(left+a)*10, y=(bottom+b)*10, angle=facing))
                else:
                    plan = {'items': items}
                    report = geometry.validate(apt, 'base', plan)
                    if report['valid']:
                        return plan, report
    return None
