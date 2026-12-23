param(
    [Parameter(Mandatory=$true)][string]$TemplateXlsb,
    [Parameter(Mandatory=$true)][string]$OutXlsb,
    [Parameter(Mandatory=$true)][string]$JsonPath
)

$ErrorActionPreference = "Stop"

Copy-Item -Path $TemplateXlsb -Destination $OutXlsb -Force
$payload = Get-Content -Path $JsonPath -Raw -Encoding UTF8 | ConvertFrom-Json

$excel = $null
$wb = $null
$tmpWb = $null

function Set-BulkValues($ws, $startRow, $startCol, $arr2d) {
    $rows = $arr2d.GetLength(0)
    $cols = $arr2d.GetLength(1)
    if ($rows -le 0 -or $cols -le 0) { return }
    $r1 = $ws.Cells.Item($startRow, $startCol)
    $r2 = $ws.Cells.Item($startRow + $rows - 1, $startCol + $cols - 1)
    $ws.Range($r1, $r2).Value2 = $arr2d
}

try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $excel.AskToUpdateLinks = $false
    $excel.ScreenUpdating = $false
    $excel.EnableEvents = $false
    $excel.AutomationSecurity = 3 # msoAutomationSecurityForceDisable

    $tmpWb = $excel.Workbooks.Add()
    $excel.Calculation = -4135 # xlCalculationManual BEFORE opening large .xlsb
    $wb = $excel.Workbooks.Open($OutXlsb, 0, $false)
    $tmpWb.Close($false)

    function Fill-KibB($sheetName, $items) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("A12:AB2500").ClearContents()
        $n = if ($null -eq $items) { 0 } else { $items.Count }
        if ($n -le 0) { return }
        $endR = 12 + $n - 1
        $arr = New-Object 'object[,]' $n, 28
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arr[$i, 0]  = [string]$it.kode_lembaga
            $arr[$i, 1]  = [string]$it.nama_lembaga
            $arr[$i, 2]  = [string]$it.tahap
            $arr[$i, 3]  = [double]$it.no
            $arr[$i, 4]  = [double]$it.no
            $arr[$i, 5]  = [string]$it.kode_rekening
            $arr[$i, 6]  = [string]$it.kelompok_rek
            $arr[$i, 7]  = [string]$it.sub_rek
            $arr[$i, 8]  = [double]$it.tgl_serial
            $arr[$i, 9]  = [string]$it.no_bukti
            $arr[$i, 10] = [string]$it.jenis
            $arr[$i, 11] = [string]$it.uraian
            $arr[$i, 12] = [string]$it.merk
            $arr[$i, 13] = [string]$it.bahan
            $arr[$i, 14] = [double]$it.tahun
            $arr[$i, 15] = [string]$it.no_seri
            $arr[$i, 16] = [string]$it.kondisi
            $arr[$i, 17] = [double]$it.vol
            $arr[$i, 18] = [string]$it.satuan
            $arr[$i, 19] = [double]$it.harga_satuan
            $arr[$i, 20] = $null # U = formula R*T
            $arr[$i, 21] = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arr[$i, 22] = 0
            $arr[$i, 23] = [string]$it.keterangan
            $arr[$i, 24] = [string]$it.jenis
            $arr[$i, 25] = [string]$it.kode_aset
            $arr[$i, 26] = [string]$it.nama_lembaga
            $arr[$i, 27] = [string]$it.kecamatan
        }
        $ws.Range("A12:A$endR").NumberFormat = "@"
        $ws.Range("F12:F$endR").NumberFormat = "@"
        $ws.Range("I12:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J12:J$endR").NumberFormat = "@"
        $ws.Range("P12:P$endR").NumberFormat = "@"
        $ws.Range("Z12:Z$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        Set-BulkValues $ws 12 1 $arr
        $ws.Range("U12:U$endR").Formula = "=R12*T12"
        $ws.Range("U12:U$endR").Calculate()
        $ws.Rows("12:$endR").AutoFit() | Out-Null
    }

    function Fill-KibE($sheetName, $items) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("A12:AA2500").ClearContents()
        $n = if ($null -eq $items) { 0 } else { $items.Count }
        if ($n -le 0) { return }
        $endR = 12 + $n - 1
        $arr = New-Object 'object[,]' $n, 27
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arr[$i, 0]  = [string]$it.kode_lembaga
            $arr[$i, 1]  = [string]$it.nama_lembaga
            $arr[$i, 2]  = [string]$it.tahap
            $arr[$i, 3]  = [double]$it.no
            $arr[$i, 4]  = [double]$it.no
            $arr[$i, 5]  = [string]$it.kode_rekening
            $arr[$i, 6]  = [string]$it.kelompok_rek
            $arr[$i, 7]  = [string]$it.sub_rek
            $arr[$i, 8]  = [double]$it.tgl_serial
            $arr[$i, 9]  = [string]$it.no_bukti
            $arr[$i, 10] = [string]$it.jenis
            $arr[$i, 11] = [string]$it.uraian
            $arr[$i, 12] = [string]$it.judul
            $arr[$i, 13] = [string]$it.pencipta
            $arr[$i, 14] = [string]$it.bahan
            $arr[$i, 15] = [string]$it.kondisi
            $arr[$i, 16] = [double]$it.vol
            $arr[$i, 17] = [string]$it.satuan
            $arr[$i, 18] = [double]$it.harga_satuan
            $arr[$i, 19] = $null # T = formula Q*S
            $arr[$i, 20] = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arr[$i, 21] = 0
            $arr[$i, 22] = [string]$it.keterangan
            $arr[$i, 23] = [string]$it.jenis
            $arr[$i, 24] = [string]$it.kode_aset
            $arr[$i, 25] = [string]$it.nama_lembaga
            $arr[$i, 26] = [string]$it.kecamatan
        }
        $ws.Range("A12:A$endR").NumberFormat = "@"
        $ws.Range("F12:F$endR").NumberFormat = "@"
        $ws.Range("I12:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J12:J$endR").NumberFormat = "@"
        $ws.Range("Y12:Y$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        Set-BulkValues $ws 12 1 $arr
        $ws.Range("T12:T$endR").Formula = "=Q12*S12"
        $ws.Range("T12:T$endR").Calculate()
        $ws.Rows("12:$endR").AutoFit() | Out-Null
    }

    function Fill-Barjas23($sheetName, $items, $isPers) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("A11:W2500").ClearContents()
        $n = if ($null -eq $items) { 0 } else { $items.Count }
        if ($n -le 0) { return }
        $endR = 11 + $n - 1
        $arr = New-Object 'object[,]' $n, 23
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arr[$i, 0]  = [string]$it.kode_lembaga
            $arr[$i, 1]  = [string]$it.nama_lembaga
            $arr[$i, 2]  = [string]$it.tahap
            $arr[$i, 3]  = [double]$it.no
            $arr[$i, 4]  = [double]$it.no
            $arr[$i, 5]  = [string]$it.kode_rekening
            $arr[$i, 6]  = [string]$it.kelompok_rek
            $arr[$i, 7]  = [string]$it.sub_rek
            $arr[$i, 8]  = [double]$it.tgl_serial
            $arr[$i, 9]  = [string]$it.no_bukti
            $arr[$i, 10] = [string]$it.uraian
            $arr[$i, 11] = [double]$it.vol
            $arr[$i, 12] = [string]$it.satuan
            $arr[$i, 13] = [double]$it.harga_satuan
            $arr[$i, 14] = $null # O = formula L*N
            $arr[$i, 15] = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arr[$i, 16] = 0
            $arr[$i, 17] = [string]$it.keterangan
            $arr[$i, 18] = if ($isPers) { [string]$it.jenis_barang } else { "" }
            $arr[$i, 19] = if ($isPers) { [string]$it.kode_barang } else { "" }
            $arr[$i, 20] = if ($isPers -and $null -ne $it.sisa_vol) { [double]$it.sisa_vol } else { $null }
            $arr[$i, 21] = [string]$it.nama_lembaga
            $arr[$i, 22] = [string]$it.kecamatan
        }
        $ws.Range("A11:A$endR").NumberFormat = "@"
        $ws.Range("F11:F$endR").NumberFormat = "@"
        $ws.Range("I11:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J11:J$endR").NumberFormat = "@"
        $ws.Range("T11:T$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        Set-BulkValues $ws 11 1 $arr
        $ws.Range("O11:O$endR").Formula = "=L11*N11"
        $ws.Range("O11:O$endR").Calculate()
        $ws.Rows("11:$endR").AutoFit() | Out-Null
    }

    function Fill-Pemeliharaan($sheetName, $items) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("A11:T2500").ClearContents()
        $n = if ($null -eq $items) { 0 } else { $items.Count }
        if ($n -le 0) { return }
        $endR = 11 + $n - 1
        $arr = New-Object 'object[,]' $n, 20
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arr[$i, 0]  = [string]$it.kode_lembaga
            $arr[$i, 1]  = [string]$it.nama_lembaga
            $arr[$i, 2]  = [string]$it.tahap
            $arr[$i, 3]  = [double]$it.no
            $arr[$i, 4]  = [double]$it.no
            $arr[$i, 5]  = [string]$it.kode_rekening
            $arr[$i, 6]  = [string]$it.kelompok_rek
            $arr[$i, 7]  = [string]$it.sub_rek
            $arr[$i, 8]  = [double]$it.tgl_serial
            $arr[$i, 9]  = [string]$it.no_bukti
            $arr[$i, 10] = [string]$it.uraian
            $arr[$i, 11] = [double]$it.vol
            $arr[$i, 12] = [string]$it.satuan
            $arr[$i, 13] = [double]$it.harga_satuan
            $arr[$i, 14] = $null # O = formula L*N
            $arr[$i, 15] = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arr[$i, 16] = 0
            $arr[$i, 17] = [string]$it.keterangan
            $arr[$i, 18] = [string]$it.nama_lembaga
            $arr[$i, 19] = [string]$it.kecamatan
        }
        $ws.Range("A11:A$endR").NumberFormat = "@"
        $ws.Range("F11:F$endR").NumberFormat = "@"
        $ws.Range("I11:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J11:J$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        Set-BulkValues $ws 11 1 $arr
        $ws.Range("O11:O$endR").Formula = "=L11*N11"
        $ws.Range("O11:O$endR").Calculate()
        $ws.Rows("11:$endR").AutoFit() | Out-Null
    }

    Fill-KibB "KIB B KAPITALISASI"       $payload.kib.'KIB B KAPITALISASI'
    Fill-KibB "KIB B TIDAK KAPITALISASI" $payload.kib.'KIB B TIDAK KAPITALISASI'
    Fill-KibE "KIB E KAPITALISASI"       $payload.kib.'KIB E KAPITALISASI'
    Fill-KibE "KIB E TIDAK KAPITALISASI" $payload.kib.'KIB E TIDAK KAPITALISASI'

    Fill-Barjas23 "PERSEDIAAN"                 $payload.persRows       $true
    Fill-Barjas23 "PAKAI HABIS NON PERSEDIAAN" $payload.nonPersRows    $false
    Fill-Barjas23 "JASA"                       $payload.jasaRows       $false
    Fill-Barjas23 "PERJALANAN DINAS"           $payload.perjalananRows $false

    Fill-Pemeliharaan "PEMELIHARAAN GEDUNG" $payload.pemGedungRows
    Fill-Pemeliharaan "PEMELIHARAAN MESIN"  $payload.pemMesinRows

    # Populate REKAP sheet (Lembar Verifikasi cols E..N) on the active school's row
    $wsRek = $wb.Worksheets.Item("REKAP")
    $targetNama = ([string]$payload.school.nama_lembaga).Trim().ToUpper()
    $targetKec  = ([string]$payload.school.kecamatan).Trim().ToUpper()

    $cdVals = $wsRek.Range("C7:D1010").Value2
    $matchRow = 0
    for ($idx = 1; $idx -le $cdVals.GetLength(0); $idx++) {
        $nVal = ([string]$cdVals[$idx, 1]).Trim().ToUpper()
        $kVal = ([string]$cdVals[$idx, 2]).Trim().ToUpper()
        if ($nVal -eq $targetNama -and ($kVal -eq $targetKec -or -not $targetKec)) {
            $matchRow = 6 + $idx
            break
        }
    }
    if ($matchRow -eq 0) {
        # Fallback: find first empty row in C7:C1010 and insert school row
        for ($idx = 1; $idx -le $cdVals.GetLength(0); $idx++) {
            $nVal = ([string]$cdVals[$idx, 1]).Trim()
            if (-not $nVal) {
                $matchRow = 6 + $idx
                $wsRek.Range("C$matchRow").Value2 = [string]$payload.school.nama_lembaga
                $wsRek.Range("D$matchRow").Value2 = [string]$payload.school.kecamatan
                break
            }
        }
    }
    if ($matchRow -gt 0) {
        $v = $payload.verifikasi
        $arrV = New-Object 'object[,]' 1, 10
        $arrV[0, 0] = [double]$v.kibBKap
        $arrV[0, 1] = [double]$v.kibBNonKap
        $arrV[0, 2] = [double]$v.kibEKap
        $arrV[0, 3] = [double]$v.kibENonKap
        $arrV[0, 4] = [double]$v.persediaan
        $arrV[0, 5] = [double]$v.nonPersediaan
        $arrV[0, 6] = [double]$v.jasa
        $arrV[0, 7] = [double]$v.pemGedung
        $arrV[0, 8] = [double]$v.pemMesin
        $arrV[0, 9] = [double]$v.perjalananDinas
        Set-BulkValues $wsRek $matchRow 5 $arrV
        $wsRek.Rows.Item($matchRow).Calculate()
    }

    $wb.Save()
    Write-Host "REKAP_ASET_OK:$OutXlsb"
}
finally {
    if ($tmpWb) { try { $tmpWb.Close($false) } catch {}; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($tmpWb) | Out-Null }
    if ($wb) { try { $wb.Close($false) } catch {}; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) | Out-Null }
    if ($excel) { try { $excel.Quit() } catch {}; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null }
}
[Environment]::Exit(0)
