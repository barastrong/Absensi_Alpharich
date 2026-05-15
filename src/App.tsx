import { useState, useEffect, useRef } from 'react'
import './App.css'

const GAS_URL     = import.meta.env.VITE_GAS_URL as string
const GAS_GET_URL = import.meta.env.VITE_GAS_GET_URL as string

// Kirim POST lewat corsproxy agar bisa pakai application/json
// dan tidak terpotong seperti no-cors mode
const PROXY = 'https://corsproxy.io/?url='

type Karyawan = { id: string; nama: string; jabatan: string; telepon: string }

// ─── Compress gambar ke base64 data URL, max 700px, quality 0.6 ───
function compressToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('FileReader gagal'))
    reader.onload = (ev) => {
      const img = new Image()
      img.onerror = () => reject(new Error('Image load gagal'))
      img.onload = () => {
        const MAX = 700
        let w = img.width
        let h = img.height
        if (w > MAX || h > MAX) {
          if (w > h) { h = Math.round(h * MAX / w); w = MAX }
          else       { w = Math.round(w * MAX / h); h = MAX }
        }
        const canvas = document.createElement('canvas')
        canvas.width  = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) { reject(new Error('Canvas gagal')); return }
        ctx.drawImage(img, 0, 0, w, h)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.6)
        console.log('📸 Compressed:', (dataUrl.length / 1024).toFixed(1), 'KB chars')
        resolve(dataUrl)
      }
      img.src = ev.target!.result as string
    }
    reader.readAsDataURL(file)
  })
}

// ─── POST ke GAS via corsproxy (fix encoding issue no-cors) ───
async function postToGAS(payload: object): Promise<void> {
  const bodyStr = JSON.stringify(payload)
  console.log('📦 Payload size:', (bodyStr.length / 1024).toFixed(1), 'KB')

  // Coba 1: lewat corsproxy (bisa baca response, encoding benar)
  try {
    const res = await fetch(PROXY + encodeURIComponent(GAS_URL), {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : bodyStr,
    })
    const text = await res.text()
    console.log('✅ Response via proxy:', text)
    return
  } catch (err) {
    console.warn('⚠️ Proxy gagal, fallback no-cors:', err)
  }

  // Fallback: langsung no-cors jika proxy error
  try {
    await fetch(GAS_URL, {
      method : 'POST',
      mode   : 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body   : bodyStr,
    })
    console.log('✅ Terkirim via no-cors (response opaque)')
  } catch (err2) {
    console.error('❌ Kedua metode gagal:', err2)
  }
}

export default function AbsensiForm() {
  const [page, setPage]           = useState(1)
  const [status, setStatus]       = useState('')
  const [jabatan, setJabatan]     = useState('')
  const [dahulu, setDahulu]       = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [searchNama, setSearchNama] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [izinDari, setIzinDari]   = useState('')
  const [izinSampai, setIzinSampai] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [foto, setFoto]           = useState<File | null>(null)
  const [fotoPreview, setFotoPreview] = useState('')
  const [fotoBase64, setFotoBase64]   = useState('')
  const [fotoLoading, setFotoLoading] = useState(false)
  const [waktu, setWaktu]         = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading]     = useState(false)
  const [karyawanList, setKaryawanList] = useState<Karyawan[]>([])
  const [loadingKaryawan, setLoadingKaryawan] = useState(true)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(PROXY + encodeURIComponent(`${GAS_GET_URL}?action=getKaryawan`))
      .then(r => r.json())
      .then((d: { karyawan: Karyawan[] }) => setKaryawanList(d.karyawan ?? []))
      .catch(() => setKaryawanList([]))
      .finally(() => setLoadingKaryawan(false))
  }, [])

  useEffect(() => {
    const tick = () => setWaktu(new Date().toLocaleString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long',
      day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node))
        setShowDropdown(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const jabatanList       = [...new Set(karyawanList.map(k => k.jabatan))].sort()
  const karyawanByJabatan = jabatan ? karyawanList.filter(k => k.jabatan === jabatan) : []
  const filtered          = karyawanByJabatan.filter(k =>
    k.nama.toLowerCase().includes(searchNama.toLowerCase())
  )

  const handleSelectKaryawan = (k: Karyawan) => {
    setSelectedId(k.id); setSearchNama(k.nama); setShowDropdown(false)
  }

  const handleFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setFoto(file)
    setFotoPreview(URL.createObjectURL(file))
    setFotoBase64('')
    setFotoLoading(true)

    try {
      const b64 = await compressToBase64(file)
      setFotoBase64(b64)
      console.log('✅ fotoBase64 siap, prefix:', b64.substring(0, 50))
    } catch (err) {
      console.error('❌ Compress gagal:', err)
      alert('Gagal memproses foto, coba lagi.')
      setFoto(null); setFotoPreview(''); setFotoBase64('')
    } finally {
      setFotoLoading(false)
    }
  }

  const handleReset = () => {
    setPage(1); setStatus(''); setJabatan(''); setDahulu(''); setKeterangan('')
    setSearchNama(''); setSelectedId(''); setFoto(null)
    setFotoPreview(''); setFotoBase64(''); setIzinDari(''); setIzinSampai('')
    setSubmitted(false); setFotoLoading(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (fotoLoading) { alert('Foto masih diproses, tunggu sebentar.'); return }
    if (foto && !fotoBase64) { alert('Foto belum siap, coba upload ulang.'); return }

    setLoading(true)

    await postToGAS({
      action           : 'submitAbsensi',
      id_pegawai       : selectedId,
      nama             : searchNama,
      status,
      jabatan,
      keterangan_waktu : dahulu,
      lokasi_kerja     : keterangan,
      izin_dari        : izinDari,
      izin_sampai      : izinSampai,
      foto             : fotoBase64,
      waktu,
    })

    setLoading(false)
    setSubmitted(true)
  }

  const statusInfo: Record<string, { icon: string; color: string }> = {
    Hadir: { icon: '✅', color: '#4f46e5' },
    Izin:  { icon: '📝', color: '#d97706' },
    Sakit: { icon: '🤒', color: '#dc2626' },
  }

  if (submitted) {
    return (
      <div className="absensi-wrapper">
        <div className="absensi-card success-card">
          <div className="success-icon">✅</div>
          <h2>Absensi Berhasil!</h2>
          <div className="success-detail">
            <p><span>ID Pegawai</span><strong>{selectedId}</strong></p>
            <p><span>Nama</span><strong>{searchNama}</strong></p>
            <p><span>Status</span><strong>{statusInfo[status]?.icon} {status}</strong></p>
            {status === 'Hadir' && <>
              <p><span>Jabatan</span><strong>{jabatan}</strong></p>
              <p><span>Keterangan</span><strong>{dahulu} — {keterangan}</strong></p>
            </>}
            {status === 'Izin' && <>
              <p><span>Jabatan</span><strong>{jabatan}</strong></p>
              <p><span>Izin</span><strong>{izinDari} s/d {izinSampai}</strong></p>
            </>}
            {status === 'Sakit' && <p><span>Jabatan</span><strong>{jabatan}</strong></p>}
            <p><span>Waktu</span><strong>{waktu}</strong></p>
          </div>
          <p className="wa-sent">✅ Absensi berhasil tersimpan</p>
          <button className="btn-primary" onClick={handleReset}>Absensi Lagi</button>
        </div>
      </div>
    )
  }

  if (page === 1) {
    return (
      <div className="absensi-wrapper">
        <div className="absensi-card">
          <div className="absensi-header">
            <h1>📋 Form Absensi</h1>
            <div className="waktu-badge">🕐 {waktu}</div>
          </div>
          <div className="step-indicator">
            <div className="step active">1</div>
            <div className="step-line" />
            <div className="step">2</div>
          </div>
          <p className="step-label">Pilih Status Kehadiran</p>
          <div className="status-grid">
            {(['Hadir', 'Izin', 'Sakit'] as const).map(s => (
              <button key={s} type="button"
                className={`status-btn ${status === s ? 'active' : ''}`}
                style={status === s ? { borderColor: statusInfo[s].color, background: statusInfo[s].color + '18' } : {}}
                onClick={() => setStatus(s)}
              >
                <span className="status-emoji">{statusInfo[s].icon}</span>
                <span className="status-label">{s}</span>
              </button>
            ))}
          </div>
          <button className="btn-primary" disabled={!status} onClick={() => setPage(2)}>Lanjut →</button>
        </div>
      </div>
    )
  }

  const isHadir = status === 'Hadir'
  const isIzin  = status === 'Izin'
  const isSakit = status === 'Sakit'

  const fotoOk    = !foto || (!fotoLoading && fotoBase64.length > 0)
  const canSubmit = selectedId && jabatan && fotoOk && (
    isHadir ? dahulu && keterangan && foto :
    isIzin  ? izinDari && izinSampai && foto :
    isSakit ? foto : true
  )

  const renderFoto = (label: string) => (
    <div className="form-group">
      <label>
        {label}
        {fotoLoading && <span style={{ marginLeft: 8, color: '#d97706', fontSize: 12 }}>⏳ Memproses...</span>}
        {!fotoLoading && fotoBase64 && <span style={{ marginLeft: 8, color: '#16a34a', fontSize: 12 }}>✅ Siap</span>}
      </label>
      <label className="foto-upload">
        {fotoPreview
          ? <img src={fotoPreview} alt="preview" className="foto-preview" />
          : <div className="foto-placeholder">{label}</div>
        }
        <input type="file" accept="image/*" capture="environment" onChange={handleFoto} hidden />
      </label>
      {foto && !fotoLoading && <p className="foto-name">📎 {foto.name}</p>}
    </div>
  )

  return (
    <div className="absensi-wrapper">
      <div className="absensi-card">
        <div className="absensi-header">
          <h1>📋 Form Absensi</h1>
          <div className="waktu-badge">🕐 {waktu}</div>
        </div>
        <div className="step-indicator">
          <div className="step done">✓</div>
          <div className="step-line active" />
          <div className="step active">2</div>
        </div>
        <p className="step-label">
          Status: <strong style={{ color: statusInfo[status]?.color }}>{statusInfo[status]?.icon} {status}</strong>
          <button className="btn-link" onClick={() => setPage(1)}>Ubah</button>
        </p>

        <form onSubmit={handleSubmit} className="absensi-form">
          <div className="form-group">
            <label>Jabatan</label>
            <select value={jabatan} onChange={e => { setJabatan(e.target.value); setSearchNama(''); setSelectedId('') }} required>
              <option value="">-- Pilih Jabatan --</option>
              {loadingKaryawan
                ? <option disabled>Memuat data...</option>
                : jabatanList.map(j => <option key={j} value={j}>{j}</option>)
              }
            </select>
          </div>

          {jabatan && (
            <div className="form-group" ref={dropdownRef}>
              <label>Cari Nama Karyawan — {jabatan}</label>
              <input type="text" placeholder="Ketik nama karyawan..."
                value={searchNama}
                onChange={e => { setSearchNama(e.target.value); setSelectedId(''); setShowDropdown(true) }}
                onFocus={() => setShowDropdown(true)}
                autoComplete="off"
              />
              {showDropdown && filtered.length > 0 && (
                <div className="dropdown">
                  {filtered.map(k => (
                    <div key={k.id} className="dropdown-item" onClick={() => handleSelectKaryawan(k)}>
                      <span className="nama">{k.nama}</span>
                      <span className="id-badge">{k.id}</span>
                    </div>
                  ))}
                </div>
              )}
              {showDropdown && filtered.length === 0 && searchNama && (
                <div className="dropdown"><div className="dropdown-empty">Tidak ada karyawan ditemukan</div></div>
              )}
              {selectedId && <div className="id-display">ID Pegawai: <strong>{selectedId}</strong></div>}
            </div>
          )}

          {isHadir && <>
            <div className="form-group">
              <label>Keterangan Waktu</label>
              <div className="radio-group">
                {(['Datang', 'Pulang'] as const).map(d => (
                  <label key={d} className={`radio-card ${dahulu === d ? 'active' : ''}`}>
                    <input type="radio" name="dahulu" value={d} onChange={() => setDahulu(d)} />
                    <span>{d === 'Datang' ? '🌅' : '🌇'} {d}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label>Lokasi Kerja</label>
              <div className="radio-group">
                {(['WFO', 'WFH', 'WFA'] as const).map(k => (
                  <label key={k} className={`radio-card ${keterangan === k ? 'active' : ''}`}>
                    <input type="radio" name="keterangan" value={k} onChange={() => setKeterangan(k)} />
                    <span>{k === 'WFO' ? '🏢' : k === 'WFH' ? '🏠' : '📍'} {k}</span>
                  </label>
                ))}
              </div>
            </div>
            {renderFoto('📷 Bukti Foto Kehadiran')}
          </>}

          {isIzin && <>
            <div className="form-row">
              <div className="form-group">
                <label>Izin Dari</label>
                <input type="date" value={izinDari} onChange={e => setIzinDari(e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Sampai</label>
                <input type="date" value={izinSampai} min={izinDari} onChange={e => setIzinSampai(e.target.value)} required />
              </div>
            </div>
            {renderFoto('📎 Bukti Foto Izin')}
          </>}

          {isSakit && renderFoto('🏥 Foto Surat Dokter')}

          <button type="submit" className="btn-primary" disabled={!canSubmit || loading || fotoLoading}>
            {fotoLoading ? '⏳ Memproses foto...' : loading ? 'Menyimpan...' : 'Submit Absensi'}
          </button>
        </form>
      </div>
    </div>
  )
}