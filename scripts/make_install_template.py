"""설치 건 엑셀의 바탕 파일 생성 (frontend/static/templates/install.xlsx). DB에 접근하지 않음.

사용자에게 바로 주는 파일이 아니라, 앱(customers-excel.js ixDownload)이 프로젝트의 그룹·서버를 채워 내려 주는 바탕이다.
앱은 아래 '본보기 줄'의 서식을 가져다 쓰므로 줄 순서를 바꾸면 customers-excel.js도 함께 고친다.
열 이름은 SB_HEADER(customers-bom.js)·SL_FIELDS(customers-servers.js)가 읽는 이름과 맞춰야 한다.
실행: pip install openpyxl && python scripts/make_install_template.py
"""
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / 'frontend/static/templates/install.xlsx'
GRAY, BLUE, YELLOW, LIGHT = (PatternFill('solid', fgColor=c) for c in ('D9D9D9', 'BDD7EE', 'FFE699', 'F2F2F2'))
LINE = Border(*[Side(style='thin', color='BFBFBF')] * 4)
CENTER = Alignment(horizontal='center', vertical='center', wrap_text=True)
LEFT = Alignment(vertical='center', wrap_text=True)

SPEC = [('파트', 16), ('설명', 70), ('수량', 10)]
# 서버 목록: 맨 앞의 서버ID는 숨긴 열 (이미 등록된 서버를 찾는 값)
SERVER = [('서버ID', 10), ('그룹', 30), ('S/N', 16), ('업무명', 24), ('Hostname', 18), ('모델', 16), ('위치', 18), ('시설번호', 18), ('비고', 24)]
LATER = [('IP', 15), ('BMC IP', 15), ('OS', 16), ('BIOS', 12), ('BMC', 12), ('RAID', 14)]
CONSIGN = 6   # 컨사인먼트 부품 이름을 적을 열


def cell(ws, r, c, v=None, fill=None, bold=False, align=LEFT, fmt=None):
    x = ws.cell(r, c, v)
    x.border, x.alignment, x.font = LINE, align, Font(name='맑은 고딕', size=10, bold=bold)
    if fill: x.fill = fill
    if fmt: x.number_format = fmt
    return x


wb = Workbook()
ws = wb.active
ws.title = '스펙'
for c, (name, w) in enumerate(SPEC, 1):
    cell(ws, 1, c, name, GRAY, True, CENTER)
    ws.column_dimensions[ws.cell(1, c).column_letter].width = w
    al = LEFT if c == 2 else CENTER
    cell(ws, 2, c, None, BLUE, True, al, '@')                          # 본보기: 그룹 제목 줄
    cell(ws, 3, c, None, None, False, al, 'General' if c == 3 else '@')   # 본보기: 부품 줄 (P/N 앞자리 0이 사라지지 않게 글자 서식)
ws.freeze_panes = 'A2'

sv = wb.create_sheet('서버 목록')
cols = [(n, w, YELLOW) for n, w in SERVER] + [(n, w, LIGHT) for n, w in LATER] + [(None, 13, BLUE)] * CONSIGN
a, b = len(SERVER), len(SERVER) + len(LATER)
bands = {1: '서버 정보', a + 1: '몰라도 되는 칸 (나중에 채워 다시 올려도 됩니다)', b + 1: '컨사인먼트 부품 (있는 건만 — 아래 칸에 부품 이름)'}
for c, (name, w, fill) in enumerate(cols, 1):
    cell(sv, 1, c, bands.get(c), fill, True, CENTER)
    cell(sv, 2, c, name, fill, True, CENTER)
    cell(sv, 3, c, None, None, False, LEFT if c in (2, 4, 9) else CENTER, '@' if c <= b else 'General')   # 본보기: 서버 줄
    sv.column_dimensions[sv.cell(2, c).column_letter].width = w
sv.column_dimensions['A'].hidden = True
for s, e in ((1, a), (a + 1, b), (b + 1, b + CONSIGN)):
    sv.merge_cells(start_row=1, start_column=s, end_row=1, end_column=e)
sv.freeze_panes = 'D3'
dv = DataValidation(type='list', formula1="'_hwm'!$D$2:$D$2", allow_blank=True, showErrorMessage=False)   # 범위는 앱이 그룹 수에 맞춤
sv.add_data_validation(dv)
dv.add('B3:B2000')

# 작성 방법 (이 시트는 읽지 않음)
g = wb.create_sheet('작성 방법')
for col, w in zip('ABCDEFGH', (16, 62, 14, 16, 16, 16, 16, 16)):
    g.column_dimensions[col].width = w
r = 1


def text(v, bold=False):
    global r
    g.cell(r, 1, v).font = Font(name='맑은 고딕', size=11 if bold else 10, bold=bold)
    r += 1


def table(head, rows, fill):
    global r
    for c, v in enumerate(head, 1): cell(g, r, c, v, fill, True, CENTER)
    r += 1
    for row in rows:
        title = fill is GRAY and row[0].isdigit()
        for c, v in enumerate(row, 1): cell(g, r, c, v, BLUE if title else None, title, LEFT if c == 2 else CENTER)
        r += 1
    r += 1


text('1. 스펙 시트 — 파란 줄(그룹) 아래에 서버 1대 기준 부품을 적습니다', True)
text('   메일에 있는 파트·설명·수량 표를 그대로 복사해 붙여도 됩니다. 줄이 모자라면 행을 삽입하세요.')
text("   다른 그룹과 스펙이 같으면 설명 칸에 '1번과 같음'이라고만 적으면 됩니다.")
text('   그룹 이름·대수는 여기서 고쳐도 반영되지 않습니다. 앱의 그룹 나누기에서 고쳐 주세요.')
table(['파트', '설명', '수량'], [
    ['1', 'A지역 · 업무명 A', '2대'], ['AB12', '2U Server 24x2.5" Chassis', '1'], ['CD34567', 'Intel Xeon 8C 3.5GHz Processor', '1'], ['EF34567', '32GB DDR5 6400MHz RDIMM', '1'],
    ['2', 'B지역 · 업무명 A', '1대'], ['', '1번과 같음', '']], GRAY)
text('2. 서버 목록 시트 — S/N을 알 때 적습니다', True)
text('   그룹별로 대수만큼 줄이 준비되어 있습니다. S/N(또는 업무명)을 적은 줄만 등록되고, 빈 줄은 무시합니다.')
text('   대수를 정하지 않은 그룹은 줄이 하나뿐이니 필요한 만큼 복사해 늘리세요. 그룹 칸은 목록에서 고를 수 있습니다.')
text('   이미 등록한 서버는 값이 채워져 있습니다. 고친 칸만 반영되고, 값을 지운 칸은 그대로 둡니다.')
text('   IP·OS·BIOS·BMC·RAID는 비워 두고 나중에 채워 올려도 됩니다.')
text('')
text('3. 컨사인먼트 부품 — 고객이 주는 부품이 있는 건만', True)
text("   서버 목록 오른쪽 파란 머리글 빈칸에 부품 이름(예: 'DDR5 16GB', 'SSD 480GB')을 적고, 서버마다 개수를 적습니다.")

# 앱이 쓰는 값: 1행 = 표시·프로젝트, 이후 그룹·서버의 내려받을 때 값 (고친 칸만 반영하기 위한 비교용)
m = wb.create_sheet('_hwm')
m['A1'] = 'hwm'
m.sheet_state = 'veryHidden'

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
print(OUT)
