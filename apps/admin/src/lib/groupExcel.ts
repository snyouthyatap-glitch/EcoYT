// 그룹 엑셀 양식 만들기와 올린 파일 읽기. exceljs는 커서 이 화면을 쓸 때만 불러온다
import type { GroupImportRow } from '../api/admin';
import { GROUP_TYPES } from '../labels';

const INPUT_SHEET = '그룹 입력';
const HEADERS = ['그룹 이름 (필수)', '유형 (필수)', '하위 그룹 (쉼표로 구분)', '별칭 (쉼표로 구분)', '상태', '메모'];
const STATUS_LABELS: Record<string, string> = { active: '운영 중', closed: '종료' };
const MAX_ROWS = 500;

const loadExcel = async () => (await import('exceljs')).default;

export async function downloadGroupTemplate() {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();

  const ws = wb.addWorksheet(INPUT_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [{ width: 24 }, { width: 12 }, { width: 32 }, { width: 24 }, { width: 12 }, { width: 30 }];
  const head = ws.getRow(1);
  head.values = HEADERS;
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F6B45' } };
  head.height = 22;
  const typeList = `"${Object.values(GROUP_TYPES).join(',')}"`;
  const statusList = `"${Object.values(STATUS_LABELS).join(',')}"`;
  for (let r = 2; r <= MAX_ROWS + 1; r++) {
    ws.getCell(`B${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [typeList], showErrorMessage: true, error: '목록에서 골라 주세요' };
    ws.getCell(`E${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [statusList], showErrorMessage: true, error: '목록에서 골라 주세요' };
  }

  const help = wb.addWorksheet('설명');
  help.columns = [{ width: 22 }, { width: 70 }];
  const lines: [string, string][] = [
    ['그룹 엑셀 등록 방법', ''],
    ['', ''],
    ['1', `'${INPUT_SHEET}' 시트에 한 줄에 그룹 하나씩 적어 주세요. 첫 줄(제목)은 지우지 마세요.`],
    ['2', '관리자 화면 > 그룹 > 엑셀로 등록에서 이 파일을 올리면 미리보기가 나와요.'],
    ['3', "미리보기에서 '새로 추가'인 줄만 등록돼요. 이미 있는 이름은 건너뛰어요(바꾸지 않아요)."],
    ['', ''],
    ['칸', '적는 법'],
    ['그룹 이름 (필수)', '예) 야탑초등학교. 이미 등록된 이름과 같으면 건너뛰어요.'],
    ['유형 (필수)', `목록에서 고르기: ${Object.values(GROUP_TYPES).join(', ')}`],
    ['하위 그룹', '반이나 팀. 쉼표로 구분. 예) 1학년 1반, 1학년 2반'],
    ['별칭', '앱 검색에 쓰는 다른 이름. 쉼표로 구분. 예) 야탑초'],
    ['상태', `${Object.values(STATUS_LABELS).join(' 또는 ')}. 비우면 운영 중`],
    ['메모', '관리자만 보는 메모'],
    ['', ''],
    ['예시', '야탑초등학교 | 학교 | 1학년 1반, 1학년 2반 | 야탑초 | 운영 중 |'],
  ];
  lines.forEach((l) => help.addRow(l));
  help.getRow(1).font = { bold: true, size: 14 };
  help.getRow(7).font = { bold: true };
  help.getColumn(2).alignment = { wrapText: true, vertical: 'top' };

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = '그룹_등록_양식.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const splitList = (s: string) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
const toCode = (label: string, labels: Record<string, string>) => {
  const t = label.replace(/\s/g, '');
  const hit = Object.entries(labels).find(([code, name]) => name.replace(/\s/g, '') === t || code === t);
  return hit ? hit[0] : label.trim();
};

// 올린 파일에서 그룹 줄을 읽는다. 빈 줄은 건너뛴다. 유형·상태는 한글 이름을 코드로 바꾸고, 모르는 값은 그대로 두어 서버가 '확인 필요'로 알려 준다
export async function readGroupFile(file: File): Promise<GroupImportRow[]> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했어요. 양식 파일에 적어서 올려 주세요');
  }
  const ws = wb.getWorksheet(INPUT_SHEET) ?? wb.worksheets[0];
  if (!ws) throw new Error('파일에 시트가 없어요');

  const rows: GroupImportRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const cell = (i: number) => row.getCell(i).text.trim();
    const values = [1, 2, 3, 4, 5, 6].map(cell);
    if (values.every((v) => !v)) return;
    rows.push({
      row: n,
      name: values[0],
      group_type: values[1] ? toCode(values[1], GROUP_TYPES) : '',
      subgroups: splitList(values[2]),
      aliases: splitList(values[3]),
      status: values[4] ? toCode(values[4], STATUS_LABELS) : 'active',
      memo: values[5],
    });
  });
  if (rows.length === 0) throw new Error('적힌 그룹이 없어요. 두 번째 줄부터 적어 주세요');
  if (rows.length > MAX_ROWS) throw new Error(`한 번에 ${MAX_ROWS}줄까지 올릴 수 있어요`);
  return rows;
}
