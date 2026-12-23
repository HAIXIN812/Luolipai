/**
 * 洛阳理工学院（乘方教务）请求层与适配层离线单元测试
 * 所有用例均使用虚构脱敏数据，不含任何真实学号、密码、Cookie 或个人信息。
 */
import assert from 'node:assert/strict'
import { createCipheriv } from 'node:crypto'
import { encryptLitPassword } from '../src/lit/crypto.ts'
import { LIT_ORIGIN, MemoryCookieJar } from '../src/lit/fetcher.ts'
import { LitClient, LitAuthExpiredError } from '../src/lit/client.ts'
import { createLitHaustOverrides, createLitSchoolService } from '../src/lit/haust.ts'
import { isLitCasAuthPage, LIT_ZHYD_BALANCE_URL, LIT_ZHYD_HOME_URL, parseLitDormHtml } from '../src/lit/dorm-parser.ts'
import { isLitCardErrorPage, LIT_ECARD_HOME_URL, parseLitCardHtml } from '../src/lit/card-parser.ts'
import { createLitCapacitorCardService } from '../src/lit/card.ts'
import { createLitCapacitorDormService } from '../src/lit/dorm.ts'
import { createEngineQueue } from '../src/android/lib/engine-queue.ts'
import {
  ALL_CAMPUS_MODULES,
  DEFAULT_CAMPUS_HOME_MODULES,
  getSecondaryCampusModules,
  moveCampusModule,
  normalizeCampusHomeModules,
  toggleCampusModule
} from '../src/lib/campus-layout.ts'
import {
  PDD_PACKAGE,
  PDD_PICKUP_URLS,
  openPddPickup
} from '../src/lib/parcel-pickup.ts'
import {
  BELL_TABLES,
  extractLitTimeHm,
  litExamRowsToExams,
  litFirstMonday,
  litGradeRowsToRecords,
  litNoticeRowsToItems,
  litPracticeToItems,
  litToCourseTable,
  litWeekOfDate,
  litWeekRowsToCourses,
  parseLitRoomByWeek,
  parseLitWeeks,
  periodTime,
  scheduleExtras,
  sessionsForWeek,
  summarizeGrades
} from '../src/adapters.ts'

async function main() {
  // 1. AES-128-ECB + PKCS7 密码加密与 Node 原生 crypto 对拍
  const samplePwd = 'MockPass#2026'
  const sampleCode = 'ab12'
  const cipher = createCipheriv('aes-128-ecb', Buffer.from(sampleCode.repeat(4), 'utf8'), null)
  const expectedHex = Buffer.concat([cipher.update(samplePwd, 'utf8'), cipher.final()]).toString('hex').toLowerCase()
  const actualHex = encryptLitPassword(samplePwd, sampleCode)
  assert.equal(actualHex, expectedHex, 'AES-128-ECB + PKCS7 小写 hex 密文应与标准实现一致')
  assert.equal(actualHex, actualHex.toLowerCase())
  assert.throws(() => encryptLitPassword(samplePwd, '123'), /4 位/)

  // 2. MemoryCookieJar 正确解析多条 Set-Cookie（含 Expires 逗号）
  const jar = new MemoryCookieJar()
  jar.updateFromHeader(
    'JSESSIONID=MOCK_SID_001; Path=/; HttpOnly; Expires=Wed, 21 Oct 2026 07:28:00 GMT, ROUTEID=nodeA; Path=/'
  )
  assert.equal(jar.get('JSESSIONID'), 'MOCK_SID_001')
  assert.equal(jar.get('ROUTEID'), 'nodeA')
  assert.equal(jar.toCookieHeader(), 'JSESSIONID=MOCK_SID_001; ROUTEID=nodeA')
  jar.updateFromHeader('JSESSIONID=MOCK_SID_002; Path=/')
  assert.equal(jar.get('JSESSIONID'), 'MOCK_SID_002')
  jar.clear()
  assert.equal(jar.toCookieHeader(), '')

  // 3. 洛阳理工真实作息时间校验
  assert.deepEqual([periodTime(1)[0], periodTime(2)[1]], ['08:00', '09:40'])
  assert.deepEqual([periodTime(3)[0], periodTime(4)[1]], ['10:00', '11:40'])
  assert.deepEqual([periodTime(5)[0], periodTime(6)[1]], ['14:30', '16:10'])
  assert.deepEqual([periodTime(5)[0], periodTime(7)[1]], ['14:30', '17:15'])
  assert.deepEqual([periodTime(7)[0], periodTime(8)[1]], ['16:30', '18:10'])
  assert.equal(BELL_TABLES.summer.name, '洛阳理工作息')

  // 4. 从任意一天反推第一周周一日期
  const cal = litFirstMonday([
    { rq: '2026-12-23', xnxqdm: '202601', zc: 17, xqxh: 3, xqmc: '星期三', zt: '1' }
  ])
  assert.ok(cal)
  assert.equal(cal.xnxqdm, '202601')
  assert.equal(cal.firstMonday, '2026-08-31')
  assert.equal(litWeekOfDate(cal.firstMonday, '2026-08-31'), 1)
  assert.equal(litWeekOfDate(cal.firstMonday, '2026-12-23'), 17)

  // 5. 个人周课表数据坑校验（xq vs qsxq、zc 乱序去重、jxcdmc2 逐周换教室、bapjxcd === "1"、ps/pe 与 qssj/jssj）
  assert.deepEqual(parseLitWeeks('7,3,1,5,3,11'), [1, 3, 5, 7, 11])
  assert.deepEqual(parseLitRoomByWeek('XC110-7,XB109-11,教A-203-15'), { 7: 'XC110', 11: 'XB109', 15: '教A-203' })
  assert.equal(extractLitTimeHm('2026-12-21 08:00:00'), '08:00')
  assert.equal(extractLitTimeHm('17:15:00'), '17:15')

  const weekRows = [
    {
      kcdm: 'CS101',
      kcmc: '数据结构',
      teaxms: '示例教师甲',
      xq: 1,
      qsxq: 2, // 故意设置与 xq 不同的 qsxq，验证绝不使用 qsxq
      zc: '11,3,1,7,5,3',
      ps: '01',
      pe: '02',
      qssj: '2026-09-01 08:00:00',
      jssj: '2026-09-01 09:40:00',
      jxcdmc: 'XA201',
      jxcdmc2: 'XC110-7,XB109-11',
      bapjxcd: '0',
      xf: '4.0'
    },
    {
      kcdm: 'PE001',
      kcmc: '大学体育',
      teaxms: '示例教师乙',
      xq: 4,
      qsxq: 5,
      zc: '2,1,3',
      ps: '05',
      pe: '07',
      qssj: '14:30',
      jssj: '17:15',
      jxcdmc: '',
      jxcdmc2: '',
      bapjxcd: '1'
    }
  ]

  const courses = litWeekRowsToCourses(weekRows)
  assert.equal(courses.length, 2)
  assert.equal(courses[0].weeks, '1,3,5,7,11')
  assert.equal(courses[0].slots.every((s) => s.weekday === 1), true, '必须使用 xq=1 而非 qsxq=2')

  // 整周/实践环节（区分“周”与“天”）
  const practiceRows = [
    {
      kcdm: 'PR01',
      kcmc: '金工实习',
      teaxms: '示例导师丙',
      jxcdmc: '工程训练中心',
      xslxmc: '周',
      qsrq: '16',
      jsrq: '17',
      xnxqdm: '202601'
    },
    {
      kcdm: 'PR02',
      kcmc: '专业认识实习',
      teaxms: '示例导师丁',
      jxcdmc: '校内实训基地',
      xslxmc: '天',
      qsrq: '2026-12-21',
      jsrq: '2026-12-25',
      xnxqdm: '202601'
    }
  ]
  const practiceItems = litPracticeToItems(practiceRows, cal.firstMonday)
  assert.equal(practiceItems.length, 2)
  assert.equal(practiceItems[0].unitType, 'week')
  assert.deepEqual(practiceItems[0].weeks, [16, 17])
  assert.equal(practiceItems[1].unitType, 'day')
  assert.deepEqual(practiceItems[1].weeks, [17])
  assert.match(practiceItems[1].timeText, /2026-12-21 至 2026-12-25/)

  const table = litToCourseTable({
    xnxqdm: '202601',
    weekRows,
    practiceRows,
    firstMonday: cal.firstMonday
  })

  // 验证同一课程在不同周自动展示对应教室
  const w1 = sessionsForWeek(table, 1)
  const w7 = sessionsForWeek(table, 7)
  const w11 = sessionsForWeek(table, 11)
  assert.equal(w1.find((s) => s.name === '数据结构')?.room, 'XA201')
  assert.equal(w7.find((s) => s.name === '数据结构')?.room, 'XC110')
  assert.equal(w11.find((s) => s.name === '数据结构')?.room, 'XB109')
  assert.equal(w1.find((s) => s.name === '数据结构')?.startTime, '08:00')
  assert.equal(w1.find((s) => s.name === '数据结构')?.endTime, '09:40')

  // 验证 bapjxcd === "1" 无场地展示为「未安排场地」且 5-7 连节解析正确
  const pe = w1.find((s) => s.name === '大学体育')
  assert.ok(pe)
  assert.equal(pe.day, 4)
  assert.equal(pe.start, 5)
  assert.equal(pe.end, 7)
  assert.equal(pe.room, '未安排场地')

  // 验证实践环节已进入 scheduleExtras 并按周准确标记 activeInWeek
  const extrasW17 = scheduleExtras(table, 17)
  assert.equal(extrasW17.length, 2)
  assert.equal(extrasW17.every((item) => item.activeInWeek), true)
  const extrasW1 = scheduleExtras(table, 1)
  assert.equal(extrasW1.every((item) => !item.activeInWeek), true)

  // 6. 成绩映射
  const grades = litGradeRowsToRecords([
    {
      cjdm: '10001',
      xnxqdm: '202502',
      xnxqmc: '2025-2026-2',
      kcmc: '高等数学',
      kcdlmc: '公共基础课',
      xdfsmc: '必修',
      xf: '5.0',
      zcj: '91',
      zcjfs: '91',
      cjjd: '4.1',
      cjfsmc: '百分制',
      isactive: '1'
    },
    {
      cjdm: '10002',
      xnxqdm: '202502',
      xnxqmc: '2025-2026-2',
      kcmc: '课程设计',
      kcdlmc: '实践环节',
      xdfsmc: '必修',
      xf: '2.0',
      zcj: '良好',
      zcjfs: '85',
      cjjd: '3.5',
      cjfsmc: '五级制',
      isactive: '0'
    }
  ])
  assert.equal(grades.length, 2)
  assert.equal(grades[0].scoreText, '91')
  assert.equal(grades[0].scoreNumeric, 91)
  assert.equal(grades[0].gpa, 4.1)
  assert.equal(grades[0].isActive, true)
  assert.equal(grades[1].scoreText, '良好')
  assert.equal(grades[1].isActive, false)

  // 7. 未读通知映射（含默认教务原文兜底与正文内嵌链接提取）
  const notices = litNoticeRowsToItems([
    { ggdm: 'N01', bt: '关于期末考试安排的通知', fbsj: '2026-12-18 10:00:00', fbdw: '教务处', ggnr: '测试通知正文' },
    { ggdm: 'N02', bt: '附带链接的通知', fbsj: '2026-12-19', fbdw: '教务处', ggnr: '请查看 https://lljw.lit.edu.cn/new/notice/detail?id=2 了解详情' }
  ])
  assert.equal(notices.length, 2)
  assert.equal(notices[0].item.source, 'jwc')
  assert.equal(notices[0].item.date, '2026-12-18')
  assert.equal(notices[0].item.url, 'https://lljw.lit.edu.cn/')
  assert.equal(notices[0].bodyText, '测试通知正文')
  assert.equal(notices[1].item.url, 'https://lljw.lit.edu.cn/new/notice/detail?id=2')

  // 8. LitClient 协议契约测试（注入 mock LitFetcher）
  const calls = []
  let cleared = false
  const client = new LitClient({
    fetcher: {
      async request(req) {
        calls.push(req)
        if (req.path === '/') {
          return { status: 200, headers: {}, text: '<html></html>', contentType: 'text/html', url: 'https://lljw.lit.edu.cn/' }
        }
        if (req.path.startsWith('/yzm?d=')) {
          return { status: 200, headers: {}, text: '', base64: 'RkFLRV9KUEVH', contentType: 'image/jpeg', url: 'https://lljw.lit.edu.cn/yzm' }
        }
        if (req.path === '/new/login') {
          if (req.body?.includes('verifycode=3020')) {
            return { status: 200, headers: {}, text: JSON.stringify({ code: -302, data: { url: '/new/login/auth' }, message: '需二次验证' }), contentType: 'application/json', url: 'https://lljw.lit.edu.cn/new/login' }
          }
          return { status: 200, headers: {}, text: JSON.stringify({ code: 0, data: { url: '/new/welcome.page' }, message: '登录成功' }), contentType: 'application/json', url: 'https://lljw.lit.edu.cn/new/login' }
        }
        if (req.path === '/new/student/xskccj/kccjDatas') {
          return { status: 200, headers: {}, text: JSON.stringify({ total: 1, rows: [{ cjdm: '1', kcmc: '测试课', isactive: '1' }] }), contentType: 'application/json', url: 'https://lljw.lit.edu.cn/new/student/xskccj/kccjDatas' }
        }
        if (req.path === '/new/curMonthXnxq') {
          return { status: 200, headers: {}, text: '<!DOCTYPE html><html><body>教务管理系统 请登录 /new/login</body></html>', contentType: 'text/html', url: 'https://lljw.lit.edu.cn/new/login' }
        }
        if (req.path === '/new/logout') {
          return { status: 200, headers: {}, text: '', contentType: 'text/html', url: 'https://lljw.lit.edu.cn/' }
        }
        throw new Error(`Unexpected path: ${req.path}`)
      },
      clearCookies() {
        cleared = true
      }
    }
  })

  await client.initSession()
  const captcha = await client.getCaptcha()
  assert.equal(captcha.dataUrl, 'data:image/jpeg;base64,RkFLRV9KUEVH')

  const loginOk = await client.login('00000000', samplePwd, sampleCode)
  assert.equal(loginOk.ok, true)
  const loginCall = calls.find((c) => c.path === '/new/login')
  assert.equal(loginCall.headers['Content-Type'], 'application/x-www-form-urlencoded; charset=UTF-8')
  assert.equal(loginCall.headers['X-Requested-With'], 'XMLHttpRequest')
  assert.equal(loginCall.headers['Accept'], 'application/json, text/javascript, */*; q=0.01')
  assert.equal(loginCall.referer, 'https://lljw.lit.edu.cn/')
  assert.ok(loginCall.body.includes(`pwd=${expectedHex}`), '登录请求必须携带 AES-128-ECB 加密后的小写 hex 密文')

  const login2fa = await client.login('00000000', samplePwd, '3020')
  assert.equal(login2fa.ok, false)
  assert.equal(login2fa.requiresSecondAuth, true)

  const gradeRes = await client.getGrades()
  assert.equal(gradeRes.total, 1)
  const gradeCall = calls.find((c) => c.path === '/new/student/xskccj/kccjDatas')
  assert.ok(gradeCall.body.includes('primarySort=+cjdm+desc+'), '成绩查询 primarySort 应正确编码为 +cjdm+desc+')
  assert.ok(gradeCall.body.includes('rows=500'))

  await assert.rejects(() => client.getCurMonthCalendar('2026-12'), LitAuthExpiredError)

  await client.logout()
  assert.equal(cleared, true)

  // 8. 成绩汇总（summarizeGrades）：优先按有效成绩计算加权 GPA 与平均分，排除挂科课程学分
  const summary = summarizeGrades([
    {
      id: 'g1',
      termCode: '202601',
      termName: '2026-2027-1',
      courseName: '高等数学A',
      category: '公共必修课',
      studyType: '必修',
      credits: 4,
      scoreText: '90',
      scoreNumeric: 90,
      gpa: 4.0,
      gradingMode: '百分制',
      isActive: true
    },
    {
      id: 'g2',
      termCode: '202601',
      termName: '2026-2027-1',
      courseName: '大学英语',
      category: '公共必修课',
      studyType: '必修',
      credits: 2,
      scoreText: '75',
      scoreNumeric: 75,
      gpa: 2.5,
      gradingMode: '百分制',
      isActive: true
    },
    {
      id: 'g3',
      termCode: '202601',
      termName: '2026-2027-1',
      courseName: '线性代数（初修未通过）',
      category: '学科基础课',
      studyType: '必修',
      credits: 3,
      scoreText: '52',
      scoreNumeric: 52,
      gpa: 0,
      gradingMode: '百分制',
      isActive: false
    }
  ])
  assert.equal(summary.totalCourses, 3)
  assert.equal(summary.activeCourses, 2)
  assert.equal(summary.passedCredits, 6)
  assert.equal(summary.weightedGpa, 3.5)
  assert.equal(summary.weightedScore, 85)

  // 9. 洛理智慧用电（zhyd.sec.lit.edu.cn/zhyd/sydl/index）HTML 解析与 CAS 过期识别（全虚构数据）
  const sampleZhydHtml = `
    <!DOCTYPE html>
    <html lang="zh"><head><title>剩余用电</title></head><body>
      <ul class="mui-table-view">
        <li class="mui-table-view-divider">宿舍信息</li>
        <li class="mui-table-view-cell">绑定楼栋<span class="mui-badge mui-badge-primary">示例苑1号学生公寓</span></li>
        <li class="mui-table-view-cell">绑定房间<span class="mui-badge mui-badge-primary">示1-101</span></li>
        <li class="mui-table-view-cell">剩余电量<span class="mui-badge mui-badge-success">56.8</span></li>
        <li class="mui-table-view-cell">剩余金额<span class="mui-badge mui-badge-success">31.81</span></li>
        <li class="mui-table-view-cell">剩余补助<span class="mui-badge mui-badge-success">12.5</span></li>
        <li class="mui-table-view-cell">剩余补助金额<span class="mui-badge mui-badge-success">7.00</span></li>
      </ul>
    </body></html>
  `
  const dormOk = parseLitDormHtml(sampleZhydHtml, 'http://zhyd.sec.lit.edu.cn/zhyd/sydl/index', '2026-12-20T09:00:00.000Z')
  assert.equal(dormOk.status, 'ok')
  if (dormOk.status === 'ok') {
    assert.equal(dormOk.room.buildName, '示例苑1号学生公寓')
    assert.equal(dormOk.room.roomName, '示1-101')
    assert.equal(dormOk.reading.remainingKwh, 56.8)
    assert.equal(dormOk.reading.remainingYuan, 31.81)
    assert.equal(dormOk.reading.subsidyKwh, 12.5)
    assert.equal(dormOk.reading.subsidyYuan, 7)
    assert.equal(dormOk.reading.quantityUnit, '度')
  }

  const dormCas = parseLitDormHtml(
    '<html><head><title>统一身份认证</title></head><body><div id="wechatQrcode"></div></body></html>',
    'http://ids.lit.edu.cn/authserver/login?service=http%3A%2F%2Fzhyd.sec.lit.edu.cn%2Fzhyd%2F'
  )
  assert.equal(dormCas.status, 'auth_required')
  assert.equal(isLitCasAuthPage('<html></html>', 'http://ids.lit.edu.cn/authserver/login'), true)

  const dormEmpty = parseLitDormHtml('<html><body><div>暂无记录</div></body></html>', 'http://zhyd.sec.lit.edu.cn/zhyd/sydl/index')
  assert.equal(dormEmpty.status, 'no_data')

  // 10. 洛理校园一卡通（ecard.lit.edu.cn/homesso/openHomePage）HTML 解析与异常识别（全虚构数据）
  const sampleEcardHtml = `
    <!DOCTYPE html>
    <html><body>
      <div class="card cardbg">
        <span style="font-size: x-large" name="showbalanceid">余额：128.5  元</span>
        <span>姓名：张三</span>
        <span>有效期：2028-07-01</span>
      </div>
      <a href="/waterpage/waterHomePage?openid=DEMO_OPENID&amp;displayflag=1&amp;id=16"><p>用水服务</p></a>
      <a href="/thirdredirect/thirdurl?redirecturi=http://waterecard.lit.edu.cn:9091/api/v1/app/host_router/authenticationNct/v8h5/User&amp;openid=DEMO_OPENID&amp;displayflag=1&amp;state=bjdk_lylg_face&amp;id=1"><p>NCT水控</p></a>
    </body></html>
  `
  const cardOk = parseLitCardHtml(sampleEcardHtml, 'http://ecard.lit.edu.cn/homesso/openHomePage', '2026-12-20T09:20:00.000Z')
  assert.equal(cardOk.status, 'ok')
  if (cardOk.status === 'ok') {
    assert.equal(cardOk.balance, '128.50')
    assert.equal(cardOk.validUntil, '2028-07-01')
    assert.equal(
      cardOk.nctWaterUrl,
      'http://ecard.lit.edu.cn/thirdredirect/thirdurl?redirecturi=http://waterecard.lit.edu.cn:9091/api/v1/app/host_router/authenticationNct/v8h5/User&openid=DEMO_OPENID&displayflag=1&state=bjdk_lylg_face&id=1'
    )
    assert.equal(
      cardOk.waterServiceUrl,
      'http://ecard.lit.edu.cn/waterpage/waterHomePage?openid=DEMO_OPENID&displayflag=1&id=16'
    )
  }

  const cardErr = parseLitCardHtml(
    '<html><body>失败原因：请使用微信客户端访问</body></html>',
    'http://ecard.lit.edu.cn/errorPage?message=wx'
  )
  assert.equal(cardErr.status, 'auth_required')

  const cardCas = parseLitCardHtml(
    '<html><head><title>统一身份认证</title></head></html>',
    'http://ids.lit.edu.cn/authserver/login?service=http%3A%2F%2Fecard.lit.edu.cn%2Fhomesso%2FopenHomePage'
  )
  assert.equal(cardCas.status, 'auth_required')

  // 11. 考试安排映射与多端点探测测试
  const mappedExams = litExamRowsToExams([
    { kcbh: 'EX02', kcmc: '数据结构', kssj: '2026-12-30(14:30-16:30)', jxcdmc: 'DE302', zwh: '18', ksfs: '闭卷' },
    { kcbh: 'EX01', kcmc: '高等数学A', ksrq: '2026-12-28', kssd: '08:30-10:30', ksdd: 'FE201', zw: '05', kslx: '期末考试' }
  ])
  assert.equal(mappedExams.length, 2)
  assert.equal(mappedExams[0].name, '高等数学A')
  assert.equal(mappedExams[0].date, '2026-12-28')
  assert.equal(mappedExams[0].time, '08:30-10:30')
  assert.equal(mappedExams[0].room, 'FE201')
  assert.equal(mappedExams[0].seat, '05')
  assert.equal(mappedExams[1].name, '数据结构')
  assert.equal(mappedExams[1].date, '2026-12-30')
  assert.equal(mappedExams[1].time, '14:30-16:30')

  const examProbeClient = new LitClient({
    fetcher: {
      async request(req) {
        if (req.path === '/new/student/xsksap/xsksapDatas') {
          return { status: 404, headers: {}, text: 'Not Found', contentType: 'text/html', url: 'https://lljw.lit.edu.cn/404' }
        }
        if (req.path === '/new/student/xsksrw/paginateXsksrw') {
          return {
            status: 200,
            headers: {},
            text: JSON.stringify({
              total: 1,
              rows: [{ kcbh: 'EX09', kcmc: '大学物理', ksrq: '2027-01-05', kssj: '09:00-11:00', jxcdmc: 'CE105', zwh: '12' }]
            }),
            contentType: 'application/json',
            url: 'https://lljw.lit.edu.cn/new/student/xsksrw/paginateXsksrw'
          }
        }
        return { status: 404, headers: {}, text: '', contentType: 'text/plain', url: 'https://lljw.lit.edu.cn/' }
      }
    }
  })
  const probedExams = await examProbeClient.getExams({ xnxqdm: '202601' })
  assert.equal(probedExams.endpoint, '/new/student/xsksrw/paginateXsksrw')
  assert.equal(probedExams.rows.length, 1)

  // 12. 校园主页自定义布局（默认展示宿舍电费、一卡通、淘宝/拼多多取件码，其余归入二级菜单）
  assert.deepEqual([...DEFAULT_CAMPUS_HOME_MODULES], ['dorm', 'card', 'taobao-pickup', 'pdd-pickup'])
  assert.deepEqual(getSecondaryCampusModules(DEFAULT_CAMPUS_HOME_MODULES), ['notices', 'grades', 'exams', 'calendar'])
  const added = toggleCampusModule(DEFAULT_CAMPUS_HOME_MODULES, 'exams')
  assert.deepEqual(added, ['dorm', 'card', 'taobao-pickup', 'pdd-pickup', 'exams'])
  assert.deepEqual(moveCampusModule(added, 'exams', -1), ['dorm', 'card', 'taobao-pickup', 'exams', 'pdd-pickup'])
  assert.deepEqual(normalizeCampusHomeModules(['card', 'invalid', 'card', 'calendar']), ['card', 'calendar'])

  // 13. Cookie 持久化与会话软过期回归测试（禁止会话过期自动踢出登录）
  const memStorage = new Map()
  const mockLocalStorage = {
    getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
    setItem: (k, v) => { memStorage.set(k, String(v)) },
    removeItem: (k) => { memStorage.delete(k) },
    key: (i) => Array.from(memStorage.keys())[i] ?? null,
    get length() { return memStorage.size }
  }
  const prevLocalStorage = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', { value: mockLocalStorage, configurable: true, writable: true })
  try {
    const jar1 = new MemoryCookieJar('test.cookie.jar')
    jar1.updateFromHeader('JSESSIONID=PERSIST_SID_999; Path=/; HttpOnly')
    const jar2 = new MemoryCookieJar('test.cookie.jar')
    assert.equal(jar2.get('JSESSIONID'), 'PERSIST_SID_999', '重启后应能从本地存储恢复 JSESSIONID')
    jar2.clear()
    const jar3 = new MemoryCookieJar('test.cookie.jar')
    assert.equal(jar3.get('JSESSIONID'), undefined, 'clear() 后应同步清空持久化 Cookie')

    // 模拟已登录并有本地缓存 -> 服务端会话过期 -> 不应自动登出，仅软过期；主动 clearCred 才真正登出
    let expired = false
    let savedCred = null
    const service = createLitSchoolService({
      fetcher: {
        async request(req) {
          if (expired) {
            return {
              status: 200,
              headers: {},
              text: '<html><body><form action="/new/login"></form></body></html>',
              contentType: 'text/html',
              url: `${LIT_ORIGIN}/new/login`
            }
          }
          if (req.path.startsWith('/new/curMonthXnxq')) {
            return {
              status: 200,
              headers: {},
              text: JSON.stringify({
                code: 0,
                data: [{ rq: '2026-12-23', xnxqdm: '202601', zc: 17, xqxh: 3, xqmc: '星期三', zt: '1' }]
              }),
              contentType: 'application/json',
              url: `${LIT_ORIGIN}${req.path}`
            }
          }
          if (req.path === '/new/student/xsksap/xsksapDatas') {
            return {
              status: 200,
              headers: {},
              text: JSON.stringify({
                total: 1,
                rows: [{ kcbh: 'EX01', kcmc: '数据结构', ksrq: '2026-12-30', kssd: '14:30-16:30', ksdd: 'DE302', zw: '18' }]
              }),
              contentType: 'application/json',
              url: `${LIT_ORIGIN}${req.path}`
            }
          }
          return { status: 200, headers: {}, text: 'ok', contentType: 'text/plain', url: `${LIT_ORIGIN}/` }
        }
      },
      credentialStore: {
        save: async (u, p) => { savedCred = { u, p }; return true },
        clear: async () => { savedCred = null; return true },
        status: async () => ({ saved: Boolean(savedCred), username: savedCred?.u || '', encryptionAvailable: true })
      }
    })

    const aliveStatus = await service.status()
    assert.equal(aliveStatus.loggedIn, true)
    assert.equal(aliveStatus.verified, true)
    const examRes = await service.refreshExams()
    assert.equal(examRes.exams.length, 1)
    assert.equal(service.cachedAcademic().exams.exams.length, 1, 'cachedAcademic 应恢复已缓存考试安排')

    expired = true
    const expiredStatus = await service.status()
    assert.equal(expiredStatus.loggedIn, true, '会话过期时应保持已登录离线态，禁止自动踢出登录')
    assert.equal(expiredStatus.verified, false, '会话过期时应标记 verified=false')
    assert.match(expiredStatus.hint || '', /会话已过期/)

    const expiredExams = await service.refreshExams()
    assert.equal(expiredExams.authRequired, true)
    assert.equal(expiredExams.stale, true)
    assert.equal(expiredExams.exams.length, 1, '会话过期刷新失败时仍应返回离线缓存')

    await service.clearCred()
    assert.equal(service.cachedAcademic().session?.loggedIn, false, '主动退出登录后应变为 loggedIn=false')
  } finally {
    if (prevLocalStorage === undefined) {
      delete globalThis.localStorage
    } else {
      Object.defineProperty(globalThis, 'localStorage', { value: prevLocalStorage, configurable: true, writable: true })
    }
  }

  // 14. 拼多多取件码一步直达（原生站内深链 + 降级拉起拼多多 App）
  assert.deepEqual([...PDD_PICKUP_URLS], [
    'pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE',
    'pinduoduo://com.xunmeng.pinduoduo/mdkd/package'
  ])
  assert.equal(
    ALL_CAMPUS_MODULES.find((m) => m.id === 'pdd-pickup')?.shortDesc,
    '一键直达拼多多取件身份码'
  )

  // 14.1 首选深链直达成功
  {
    const externalCalls = []
    const launchCalls = []
    const res = await openPddPickup({
      isNative: true,
      openExternal: async (url) => {
        externalCalls.push(url)
        return url === PDD_PICKUP_URLS[0]
      },
      launchApp: async (pkg) => {
        launchCalls.push(pkg)
        return { launched: true, installed: true }
      }
    })
    assert.equal(res.ok, true)
    assert.deepEqual(externalCalls, [PDD_PICKUP_URLS[0]])
    assert.deepEqual(launchCalls, [])
  }

  // 14.2 首选深链失败 -> 次选深链直达成功
  {
    const externalCalls = []
    const launchCalls = []
    const res = await openPddPickup({
      isNative: true,
      openExternal: async (url) => {
        externalCalls.push(url)
        return url === PDD_PICKUP_URLS[1]
      },
      launchApp: async (pkg) => {
        launchCalls.push(pkg)
        return { launched: true, installed: true }
      }
    })
    assert.equal(res.ok, true)
    assert.deepEqual(externalCalls, [...PDD_PICKUP_URLS])
    assert.deepEqual(launchCalls, [])
  }

  // 14.3 深链均失败 -> 降级拉起拼多多 App（绝不打开会被微信拦截的网页）
  {
    const externalCalls = []
    const launchCalls = []
    const res = await openPddPickup({
      isNative: true,
      openExternal: async (url) => {
        externalCalls.push(url)
        return false
      },
      launchApp: async (pkg) => {
        launchCalls.push(pkg)
        return { launched: true, installed: true }
      }
    })
    assert.equal(res.ok, true)
    assert.equal(res.fallbackApp, true)
    assert.match(res.message || '', /多多驿站/)
    assert.deepEqual(externalCalls, [...PDD_PICKUP_URLS])
    assert.deepEqual(launchCalls, [PDD_PACKAGE])
  }

  // 14.4 未安装拼多多客户端
  {
    const res = await openPddPickup({
      isNative: true,
      openExternal: async () => false,
      launchApp: async () => ({ launched: false, installed: false })
    })
    assert.equal(res.ok, false)
    assert.match(res.message || '', /未检测到拼多多/)
  }

  // 14.5 非原生端提示在安卓端打开
  {
    let called = false
    const res = await openPddPickup({
      isNative: false,
      openExternal: async () => {
        called = true
        return true
      },
      launchApp: async () => ({ launched: false, installed: false })
    })
    assert.equal(res.ok, false)
    assert.equal(called, false)
    assert.match(res.message || '', /安卓端/)
  }

  // 15. NCT 水控 404 防护、隐藏 WebView 串行化、清缓存与登录态隔离、退登在途防回写与去河科大残留回归测试
  {
    assert.equal(isLitCardErrorPage('<html><body>糟糕，页面丢失</body></html>', LIT_ECARD_HOME_URL), true)

    const memStorage2 = new Map()
    const mockLocalStorage2 = {
      getItem: (k) => (memStorage2.has(k) ? memStorage2.get(k) : null),
      setItem: (k, v) => { memStorage2.set(k, String(v)) },
      removeItem: (k) => { memStorage2.delete(k) },
      key: (i) => Array.from(memStorage2.keys())[i] ?? null,
      get length() { return memStorage2.size }
    }
    const prevLs2 = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', { value: mockLocalStorage2, configurable: true, writable: true })
    try {
      const freshEcardHtml = `
        <html><body>
          <span name="showbalanceid">余额：88.40 元</span>
          <span>有效期：2028-07-01</span>
          <a href="/thirdredirect/thirdurl?redirecturi=http://waterecard.lit.edu.cn:9091/api/v1/app/host_router/authenticationNct/v8h5/User&amp;openid=FRESH_OID&amp;displayflag=1&amp;state=bjdk_lylg_face&amp;id=1">NCT水控</a>
        </body></html>
      `
      const staleCachedCard = {
        fetchedAt: '2026-12-20T01:00:00.000Z',
        balance: '66.00',
        stale: false,
        authRequired: false,
        nctWaterUrl: 'http://ecard.lit.edu.cn/thirdredirect/thirdurl?openid=OLD_OID&id=1'
      }
      mockLocalStorage2.setItem('lit.cache.card', JSON.stringify(staleCachedCard))

      let fakeNow = 1_700_000_000_000
      let httpCalls = 0
      let hiddenLoads = 0
      let hasEcardCookie = true
      let hasCasCookie = true
      let httpReturnsExpired = true
      let httpHasSetCookie = false
      const clearedHosts = []
      const queue = createEngineQueue()

      const cardRuntime = {
        getCookies: async (url) => {
          if (url.includes('ids.lit.edu.cn')) return hasCasCookie ? 'TGC=MOCK_TGC' : ''
          if (url.includes('ecard.lit.edu.cn')) return hasEcardCookie ? 'JSESSIONID=ECARD_SID' : ''
          return ''
        },
        loadHidden: async (url) => {
          hiddenLoads += 1
          if (url === LIT_ECARD_HOME_URL && hasCasCookie) {
            hasEcardCookie = true
            httpReturnsExpired = false
            return LIT_ECARD_HOME_URL
          }
          return 'http://ids.lit.edu.cn/authserver/login'
        },
        evalHidden: async () => freshEcardHtml,
        openOverlay: async () => ({ shown: true }),
        closeOverlay: async () => ({ closed: true }),
        isOverlayOpen: async () => false,
        currentOverlayUrl: async () => '',
        clearCookiesForHosts: async (hosts) => { clearedHosts.push(hosts) },
        withEngine: (fn, priority, key) => queue.enqueue(fn, priority, key),
        sleep: async () => {}
      }

      const cardSvc = createLitCapacitorCardService({
        runtime: cardRuntime,
        now: () => fakeNow,
        httpGet: async (url) => {
          httpCalls += 1
          if (httpReturnsExpired) {
            return {
              status: 200,
              url: 'http://ids.lit.edu.cn/authserver/login?service=ecard',
              html: '<html><title>统一身份认证</title></html>',
              hasSetCookie: false
            }
          }
          return {
            status: 200,
            url,
            html: freshEcardHtml,
            hasSetCookie: httpHasSetCookie
          }
        }
      })

      // 15.1 冷启动尽管缓存已有旧 nctWaterUrl，但仍须先验活并经 openHomePage 静默续签拿新链接
      const prep1 = await cardSvc.prepareNctWater()
      assert.equal(prep1.status, 'ready')
      if (prep1.status === 'ready') {
        assert.equal(prep1.refreshed, true)
        assert.match(prep1.url, /FRESH_OID/)
      }
      assert.equal(hiddenLoads, 1, 'ecard 会话过期应走 1 次隐藏 WebView 静默续签，并直接消费 WebView HTML')
      assert.equal(httpCalls, 1, '静默续签成功后不应再发冗余二次 HTTP 请求')

      // 15.2 90 秒窗口内再次进入 NCT 水控：零延迟直达，不重复打接口或隐藏 WebView
      fakeNow += 30_000
      const prep2 = await cardSvc.prepareNctWater()
      assert.equal(prep2.status, 'ready')
      if (prep2.status === 'ready') {
        assert.equal(prep2.refreshed, false)
      }
      assert.equal(httpCalls, 1)
      assert.equal(hiddenLoads, 1)

      // 15.3 超过 90 秒后再次进入：重新快速验活；若服务端返回 Set-Cookie 轮换，自动 WebView 预热同步 Cookie
      fakeNow += 70_000
      httpHasSetCookie = true
      const prep3 = await cardSvc.prepareNctWater()
      assert.equal(prep3.status, 'ready')
      assert.equal(httpCalls, 2)
      assert.equal(hiddenLoads, 2, 'Set-Cookie 轮换时应经隐藏 WebView 同步 CookieManager')
      httpHasSetCookie = false

      // 15.4 clearCache 仅清业务缓存，严禁清 CAS / 一卡通登录态 Cookie
      await cardSvc.clearCache()
      assert.equal(cardSvc.cached(), null)
      assert.equal(clearedHosts.length, 0, 'clearCache 绝不能清除登录态 Cookie')

      // 15.5 clearSession 退登：清 Cookie 且拦截在途旧请求回写缓存
      const delayedHttp = Promise.withResolvers()
      const slowCardSvc = createLitCapacitorCardService({
        runtime: cardRuntime,
        now: () => fakeNow,
        httpGet: () => delayedHttp.promise
      })
      const inFlight = slowCardSvc.refresh()
      await slowCardSvc.clearSession()
      assert.equal(clearedHosts.length, 1)
      assert.match(clearedHosts[0], /ids\.lit\.edu\.cn/)
      delayedHttp.resolve({ status: 200, url: LIT_ECARD_HOME_URL, html: freshEcardHtml, hasSetCookie: false })
      await inFlight
      assert.equal(slowCardSvc.cached(), null, '退出登录后在途旧响应不得回写本地缓存')

      // 15.6 card 与 dorm 并发静默 CAS 续签必须通过共享队列严格串行，峰值并发 = 1
      let activeHidden = 0
      let peakHidden = 0
      const sharedQ = createEngineQueue()
      const sharedRuntime = {
        getCookies: async (url) => (url.includes('ids.lit.edu.cn') ? 'TGC=MOCK_TGC' : ''),
        loadHidden: async (url) => {
          activeHidden += 1
          peakHidden = Math.max(peakHidden, activeHidden)
          await new Promise((r) => setTimeout(r, 25))
          activeHidden -= 1
          return url
        },
        evalHidden: async () => freshEcardHtml,
        openOverlay: async () => ({ shown: true }),
        closeOverlay: async () => ({ closed: true }),
        isOverlayOpen: async () => false,
        currentOverlayUrl: async () => '',
        clearCookiesForHosts: async () => {},
        withEngine: (fn, priority, key) => sharedQ.enqueue(fn, priority, key),
        sleep: async () => {}
      }
      const c1 = createLitCapacitorCardService({
        runtime: sharedRuntime,
        httpGet: async () => ({ status: 401, url: LIT_ECARD_HOME_URL, html: '', hasSetCookie: false })
      })
      const d1 = createLitCapacitorDormService({
        runtime: sharedRuntime,
        httpGet: async () => ({ status: 200, url: LIT_ZHYD_BALANCE_URL, html: sampleZhydHtml })
      })
      await Promise.all([c1.refresh(), d1.query()])
      assert.equal(peakHidden, 1, '一卡通与宿舍电费静默 CAS 续签必须严格串行共用隐藏 WebView')

      // 15.7 createLitHaustOverrides 架构隔离：不调用旧河科大 base.cached、不暴露充电后端、清缓存不毁登录态
      let baseCachedCalled = false
      let baseClearCacheCalled = false
      let cardClearCacheCalls = 0
      let cardClearSessionCalls = 0
      let dormClearCacheCalls = 0
      let dormClearSessionCalls = 0
      const mockCard = {
        refresh: async () => ({ fetchedAt: '', balance: '10.00' }),
        prepareNctWater: async () => ({ status: 'ready', url: 'http://ecard.lit.edu.cn/thirdredirect/thirdurl?id=1', card: { fetchedAt: '', balance: '10.00' }, refreshed: false }),
        authorize: async () => true,
        cached: () => ({ fetchedAt: '', balance: '10.00' }),
        clearCache: async () => { cardClearCacheCalls += 1 },
        clearSession: async () => { cardClearSessionCalls += 1 },
        clear: async () => { cardClearSessionCalls += 1 }
      }
      const mockDorm = {
        getRoom: async () => null,
        saveRoom: async () => true,
        listRooms: async () => ({ status: 'ok', options: [] }),
        query: async () => ({ status: 'auth_required', message: '' }),
        resetSession: () => {},
        authorize: async () => true,
        clearCache: async () => { dormClearCacheCalls += 1 },
        clearSession: async () => { dormClearSessionCalls += 1 },
        clear: async () => { dormClearSessionCalls += 1 }
      }
      let examRequests = 0
      const overrides = createLitHaustOverrides(
        {
          chargeSiteDetail: async () => { throw new Error('must not be exposed') },
          chargeFavorites: async () => { throw new Error('must not be exposed') },
          chargeNotifySubs: async () => { throw new Error('must not be exposed') },
          chargeDeviceState: async () => { throw new Error('must not be exposed') },
          cached: async () => { baseCachedCalled = true; return {} },
          clearCache: async () => { baseClearCacheCalled = true; return true },
          noticeBody: async () => ({ title: '', text: '', date: '', url: '' })
        },
        {
          fetcher: {
            async request(req) {
              if (req.path === '/new/student/xsksap/xsksapDatas') {
                examRequests += 1
                await new Promise((r) => setTimeout(r, 15))
                return { status: 200, headers: {}, text: JSON.stringify({ total: 0, rows: [] }), contentType: 'application/json', url: `${LIT_ORIGIN}${req.path}` }
              }
              return { status: 200, headers: {}, text: JSON.stringify({ code: 0, data: [] }), contentType: 'application/json', url: `${LIT_ORIGIN}${req.path}` }
            }
          },
          cardService: mockCard,
          dormService: mockDorm
        }
      )

      assert.equal(overrides.chargeSiteDetail, undefined, '洛理派覆盖层必须屏蔽旧河科大充电后端')
      assert.equal(overrides.chargeFavorites, undefined)
      assert.equal(overrides.chargeDeviceState, undefined)
      const cachedRes = await overrides.cached()
      assert.equal(baseCachedCalled, false, '冷启动 cached() 绝不能调用旧河科大 base.cached()')
      assert.equal(cachedRes.card?.balance, '10.00')

      await Promise.all([overrides.refreshExams(), overrides.refreshExams()])
      assert.equal(examRequests, 1, '并发教务考试刷新应自动合并为单次网络请求')

      await overrides.clearCache()
      assert.equal(cardClearCacheCalls, 1)
      assert.equal(dormClearCacheCalls, 1)
      assert.equal(cardClearSessionCalls, 0, 'clearCache 不得触发 card.clearSession')
      assert.equal(dormClearSessionCalls, 0, 'clearCache 不得触发 dorm.clearSession')
      assert.equal(baseClearCacheCalled, true)

      await overrides.clearCred()
      assert.equal(cardClearSessionCalls, 1)
      assert.equal(dormClearSessionCalls, 1)
    } finally {
      if (prevLs2 === undefined) {
        delete globalThis.localStorage
      } else {
        Object.defineProperty(globalThis, 'localStorage', { value: prevLs2, configurable: true, writable: true })
      }
    }
  }

  console.log('ALL LIT ADAPTER & CLIENT TESTS PASSED')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
