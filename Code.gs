// ============================================================
// Google Apps Script — Absensi Alpharich
// Deploy: Execute as "Me", Access "Anyone"
// ============================================================

const SHEET_KARYAWAN  = 'Absensi'
const SHEET_ABSENSI   = 'Data Absensi'
const DRIVE_FOLDER_ID = '1viX858WKEnIdNkicWGyts1YxyWyP76-h'
const FONNTE_TOKEN    = 'Q7ar5yVA1cGb1hNcmS7M'

function doGet(e) {
  var action   = e.parameter.action
  var callback = e.parameter.callback
  var result   = action === 'getKaryawan' ? getKaryawan() : { error: 'Action tidak dikenali' }

  if (callback) {
    var out = ContentService.createTextOutput(callback + '(' + JSON.stringify(result) + ')')
    out.setMimeType(ContentService.MimeType.JAVASCRIPT)
    return out
  }

  var out = ContentService.createTextOutput(JSON.stringify(result))
  out.setMimeType(ContentService.MimeType.JSON)
  return out
}

function doPost(e) {
  try {
    if (!e) return ContentService.createTextOutput('Jangan run manual.')

    var data
    try {
      data = JSON.parse(e.postData.contents)
    } catch(err) {
      Logger.log('parse error: ' + err)
      data = e.parameter
    }

    if (data.action === 'submitAbsensi') {
      return submitAbsensi(data)
    }

  } catch(err) {
    Logger.log('doPost error: ' + err)
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON)
  }

  return ContentService
    .createTextOutput(JSON.stringify({ success: true }))
    .setMimeType(ContentService.MimeType.JSON)
}

function getKaryawan() {
  var ss    = SpreadsheetApp.getActiveSpreadsheet()
  var sheet = ss.getSheetByName(SHEET_KARYAWAN)

  if (!sheet) {
    var allSheets = ss.getSheets()
    Logger.log('Sheet tersedia: ' + allSheets.map(function(s){ return s.getName() }).join(', '))
    sheet = allSheets[0]
  }

  var rows    = sheet.getDataRange().getValues()
  var headers = rows[0]
  var idIdx   = headers.indexOf('ID')
  var namaIdx = headers.indexOf('Nama')
  var telpIdx = headers.indexOf('No Telepon')
  var jabIdx  = headers.indexOf('Jabatan')

  var karyawan = rows.slice(1)
    .filter(function(r) { return r[idIdx] })
    .map(function(r) {
      return {
        id      : String(r[idIdx]),
        nama    : r[namaIdx],
        telepon : String(r[telpIdx]),
        jabatan : r[jabIdx]
      }
    })

  return { karyawan: karyawan }
}

function submitAbsensi(data) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet()
  var sheet = ss.getSheetByName(SHEET_ABSENSI)

  if (!sheet) sheet = ss.insertSheet(SHEET_ABSENSI)

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Timestamp', 'ID Pegawai', 'Nama', 'Jabatan', 'Status',
                     'Keterangan Waktu', 'Lokasi Kerja', 'Izin Dari', 'Izin Sampai', 'Foto', 'Waktu Absensi'])
    sheet.getRange(1, 1, 1, 11).setFontWeight('bold').setBackground('#4f46e5').setFontColor('#ffffff')
    sheet.setFrozenRows(1)
  }

  var linkFoto = '-'
  if (data.foto && data.foto.indexOf('base64,') !== -1) {
    try {
      var folder       = DriveApp.getFolderById(DRIVE_FOLDER_ID)
      var parts        = data.foto.split(',')
      var header       = parts[0]
      var base64Data   = parts[1]
      var mimeType     = header.split(':')[1].split(';')[0]
      var ext          = mimeType.split('/')[1] || 'jpg'
      var fileName     = 'absensi_' + data.id_pegawai + '_' + new Date().getTime() + '.' + ext
      var blob         = Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, fileName)
      var file         = folder.createFile(blob)
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
      linkFoto         = file.getUrl()
      Logger.log('Foto tersimpan di: ' + linkFoto)
    } catch(err) {
      Logger.log('Gagal upload foto: ' + err.toString())
      linkFoto = 'Error: ' + err.message
    }
  }

  sheet.appendRow([
    new Date(),
    data.id_pegawai,
    data.nama,
    data.jabatan          || '-',
    data.status,
    data.keterangan_waktu || '-',
    data.lokasi_kerja     || '-',
    data.izin_dari        || '-',
    data.izin_sampai      || '-',
    linkFoto,
    data.waktu
  ])

  if (linkFoto !== '-' && linkFoto.indexOf('Error') === -1) {
    var row = sheet.getLastRow()
    sheet.getRange(row, 10).setFormula('=HYPERLINK("' + linkFoto + '","Lihat Foto")')
  }

  var karyawanSheet = ss.getSheetByName(SHEET_KARYAWAN)
  var rows          = karyawanSheet.getDataRange().getValues()
  var headers       = rows[0]
  var idIdx         = headers.indexOf('ID')
  var telpIdx       = headers.indexOf('No Telepon')
  var namaIdx       = headers.indexOf('Nama')

  var karyawan = null
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIdx]) === String(data.id_pegawai)) {
      karyawan = rows[i]; break
    }
  }

  if (!karyawan) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: true, message: 'Absensi tersimpan, nomor tidak ditemukan' }))
      .setMimeType(ContentService.MimeType.JSON)
  }

  var noTelp = String(karyawan[telpIdx])
  var nama   = karyawan[namaIdx]
  Logger.log('Kirim WA ke: 62' + noTelp)

  var pesan = 'Assalamualaikum ' + nama + ' 👋\n\n'
            + 'Berikut konfirmasi absensi Anda:\n\n'
            + '📋 *Status*     : ' + data.status + '\n'
            + '🏷️ *Jabatan*    : ' + (data.jabatan || '-') + '\n'

  if (data.status === 'Hadir') {
    pesan += '🕐 *Keterangan* : ' + (data.keterangan_waktu || '-') + '\n'
    pesan += '📍 *Lokasi*     : ' + (data.lokasi_kerja || '-') + '\n'
  } else if (data.status === 'Izin') {
    pesan += '📅 *Izin Dari*  : ' + (data.izin_dari || '-') + '\n'
    pesan += '📅 *Izin Sampai*: ' + (data.izin_sampai || '-') + '\n'
  }

  pesan += '🗓️ *Waktu*      : ' + data.waktu + '\n'
  if (linkFoto !== '-' && linkFoto.indexOf('Error') === -1) pesan += '\n📎 *Bukti Foto* :\n' + linkFoto
  pesan += '\n\nHarap disimpan sebagai bukti kehadiran Anda.\nTerima kasih 🙏'

  var waRes = UrlFetchApp.fetch('https://api.fonnte.com/send', {
    method     : 'post',
    contentType: 'application/json',
    headers    : { 'Authorization': FONNTE_TOKEN },
    payload    : JSON.stringify({ target: '62' + noTelp, message: pesan }),
    muteHttpExceptions: true
  })

  Logger.log('Fonnte: ' + waRes.getContentText())

  return ContentService
    .createTextOutput(JSON.stringify({ success: true }))
    .setMimeType(ContentService.MimeType.JSON)
}
