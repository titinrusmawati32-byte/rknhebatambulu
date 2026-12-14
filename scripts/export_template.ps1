param(
    [Parameter(Mandatory=$true)][string]$TemplateXlsx,
    [Parameter(Mandatory=$true)][string]$OutXlsx,
    [Parameter(Mandatory=$true)][string]$JsonPath
)

$ErrorActionPreference = "Stop"

Copy-Item -Path $TemplateXlsx -Destination $OutXlsx -Force
$payload = Get-Content -Path $JsonPath -Raw -Encoding UTF8 | ConvertFrom-Json

$excel = $null
$wb = $null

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

    $wb = $excel.Workbooks.Open($OutXlsx, 0, $false)
    $excel.Calculation = -4135 # xlCalculationManual

    # 1. Fix defined names & broken external links
    $toDelete = @()
    foreach ($nm in $wb.Names) {
        try {
            $ref = [string]$nm.RefersTo
            if ($ref -match '\[\d+\]' -or $ref -match '#REF!') {
                $toDelete += $nm
            }
        } catch {}
    }
    foreach ($nm in $toDelete) { try { $nm.Delete() } catch {} }

    $nameDefs = @{
        "kecamatan"    = '=Utama!$C$6'
        "namalembaga"  = '=Utama!$C$8'
        "TRIWULAN_KE"  = '=Utama!$C$14'
        "tgl_cetak"    = '=Utama!$C$50'
        "kode_lembaga" = '=Utama!$C$6'
        "kode_lokasi"  = '=IFERROR(INDEX(DATALEMBAGA!$E$2:$E$1076;MATCH(Utama!$C$8;DATALEMBAGA!$D$2:$D$1076;0));"")'
        "kode_barang"  = "='Kobar Aset Tetap'!`$A`$8:`$C`$13351"
    }
    foreach ($k in $nameDefs.Keys) {
        try { $wb.Names.Item($k).Delete() } catch {}
        $null = $wb.Names.Add($k, $nameDefs[$k])
    }

    # 1b. Kode Rekening Belanja row 238 (5.1.02.02.01.0066)
    $wsKRB = $wb.Worksheets.Item("Kode Rekening Belanja")
    $wsKRB.Range("A238").NumberFormat = "@"
    $wsKRB.Range("A238").Value2 = "5.1.02.02.01.0066"
    $wsKRB.Range("B238").Value2 = "Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan"
    $wsKRB.Range("C238").Value2 = "Belanja Kursus/Pelatihan/Sosialisasi (Registrasi)"

    # 2. Populate Utama
    $wsU = $wb.Worksheets.Item("Utama")
    $id = $payload.identitas
    $tahunStr = [string]$id.tahun
    $wsU.Range("I2").Value2  = [double]$id.tahun
    $wsU.Range("C6").Value2  = [string]$id.kecamatan
    $wsU.Range("C8").Value2  = [string]$id.nama_lembaga
    $wsU.Range("C10").Value2 = [string]$id.alamat
    $wsU.Range("C12").Value2 = [string]$id.desa
    $wsU.Range("C14").Value2 = [string]$id.tahap
    $wsU.Range("C16").Value2 = [string]$id.kode_surat
    $wsU.Range("C18").NumberFormat = "@"; $wsU.Range("C18").Value2 = [string]$id.kode_wilayah
    $wsU.Range("C20").NumberFormat = "@"; $wsU.Range("C20").Value2 = [string]$id.npsn
    $wsU.Range("C24").Value2 = [string]$id.ks_nama
    $wsU.Range("C26").NumberFormat = "@"; $wsU.Range("C26").Value2 = [string]$id.ks_nip
    $wsU.Range("C28").Value2 = [string]$id.ks_pangkat
    $wsU.Range("C30").Value2 = [string]$id.bendahara_nama
    $wsU.Range("C32").NumberFormat = "@"; $wsU.Range("C32").Value2 = [string]$id.bendahara_nip
    $wsU.Range("C34").Value2 = [string]$id.bendahara_pangkat
    $wsU.Range("C36").Value2 = [string]$id.pengurus_nama
    $wsU.Range("C38").NumberFormat = "@"; $wsU.Range("C38").Value2 = [string]$id.pengurus_nip
    $wsU.Range("C40").Value2 = [string]$id.pengurus_pangkat
    $wsU.Range("C42").Value2 = [string]$id.no_sk_pengurus
    $wsU.Range("C44").Value2 = [string]$id.operator_nama
    $wsU.Range("C46").NumberFormat = "@"; $wsU.Range("C46").Value2 = [string]$id.operator_nip
    $wsU.Range("C48").Value2 = [string]$id.operator_pangkat
    $wsU.Range("C50").NumberFormat = "dd mmmm yyyy"; $wsU.Range("C50").Value2 = [double]$id.tgl_cetak_serial
    $wsU.Range("C52").Value2 = [string]$id.hp_operator

    # 3. FILE REKON & PERSEDIAAN
    $pRows = $payload.persRows
    $nP = $pRows.Count
    $wsFR = $wb.Worksheets.Item("FILE REKON")
    $wsFR.Range("A11:U300").ClearContents()
    $wsFR.Range("X11:Z300").ClearContents()

    $wsPers = $wb.Worksheets.Item("PERSEDIAAN")
    $wsPers.Range("E13:U300").ClearContents()

    if ($nP -gt 0) {
        $frEnd = 11 + $nP - 1
        $arrFR_ABC = New-Object 'object[,]' $nP, 3
        $arrFR_FK  = New-Object 'object[,]' $nP, 6
        $arrFR_MR  = New-Object 'object[,]' $nP, 6
        $arrFR_T   = New-Object 'object[,]' $nP, 1
        $arrFR_XYZ = New-Object 'object[,]' $nP, 3

        $pEnd = 13 + $nP - 1
        $arrP_DEF = New-Object 'object[,]' $nP, 3
        $arrP_IN  = New-Object 'object[,]' $nP, 6
        $arrP_PQR = New-Object 'object[,]' $nP, 3
        $arrP_SU  = New-Object 'object[,]' $nP, 3

        for ($i = 0; $i -lt $nP; $i++) {
            $p = $pRows[$i]
            $arrFR_ABC[$i, 0] = [double]$p.no
            $arrFR_ABC[$i, 1] = [double]$p.tgl_nota_serial
            $arrFR_ABC[$i, 2] = [string]$p.kode_rekening

            $arrFR_FK[$i, 0] = [double]$p.tgl_kwitansi_serial
            $arrFR_FK[$i, 1] = [string]$p.no_bukti
            $arrFR_FK[$i, 2] = [string]$p.uraian
            $arrFR_FK[$i, 3] = [double]$p.vol
            $arrFR_FK[$i, 4] = [string]$p.satuan
            $arrFR_FK[$i, 5] = [double]$p.harga_satuan

            $arrFR_MR[$i, 0] = if ($null -ne $p.jumlah_nota) { [double]$p.jumlah_nota } else { $null }
            $arrFR_MR[$i, 1] = [string]$p.toko
            $arrFR_MR[$i, 2] = [string]$p.penerima
            $arrFR_MR[$i, 3] = [string]$p.nip_penerima
            $arrFR_MR[$i, 4] = [string]$p.jenis_barang
            $arrFR_MR[$i, 5] = [string]$p.kode_barang

            $arrFR_T[$i, 0] = [double]$p.agenda_no
            $arrFR_XYZ[$i, 0] = [double]$p.out_day
            $arrFR_XYZ[$i, 1] = [string]$p.out_month
            $arrFR_XYZ[$i, 2] = [double]$p.out_year

            $arrP_DEF[$i, 0] = [double]$p.no
            $arrP_DEF[$i, 1] = [double]$p.no
            $arrP_DEF[$i, 2] = [string]$p.kode_rekening

            $arrP_IN[$i, 0] = [double]$p.tgl_kwitansi_serial
            $arrP_IN[$i, 1] = [string]$p.no_bukti
            $arrP_IN[$i, 2] = [string]$p.uraian
            $arrP_IN[$i, 3] = [double]$p.vol
            $arrP_IN[$i, 4] = [string]$p.satuan
            $arrP_IN[$i, 5] = [double]$p.harga_satuan

            $arrP_PQR[$i, 0] = if ($null -ne $p.jumlah_nota) { [double]$p.jumlah_nota } else { $null }
            $arrP_PQR[$i, 1] = 0
            $arrP_PQR[$i, 2] = [string]$p.keterangan

            $arrP_SU[$i, 0] = [string]$p.jenis_barang
            $arrP_SU[$i, 1] = $null
            $arrP_SU[$i, 2] = [double]$p.sisa_vol
        }

        $wsFR.Range("B11:B$frEnd").NumberFormat = "dd/mm/yyyy"
        $wsFR.Range("C11:C$frEnd").NumberFormat = "@"
        $wsFR.Range("F11:F$frEnd").NumberFormat = "dd/mm/yyyy"
        $wsFR.Range("G11:G$frEnd").NumberFormat = "@"
        $wsFR.Range("P11:P$frEnd").NumberFormat = "@"
        $wsFR.Range("R11:R$frEnd").NumberFormat = "@"
        if ($wsFR.Columns.Item("G").ColumnWidth -lt 30) { $wsFR.Columns.Item("G").ColumnWidth = 30 }
        Set-BulkValues $wsFR 11 1  $arrFR_ABC
        Set-BulkValues $wsFR 11 6  $arrFR_FK
        Set-BulkValues $wsFR 11 13 $arrFR_MR
        Set-BulkValues $wsFR 11 20 $arrFR_T
        Set-BulkValues $wsFR 11 24 $arrFR_XYZ
        $wsFR.Range("D11:D$frEnd").Formula  = "=IFERROR(VLOOKUP(C11,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $wsFR.Range("E11:E$frEnd").Formula  = "=IFERROR(VLOOKUP(C11,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $wsFR.Range("L11:L$frEnd").Formula  = "=I11*K11"
        $wsFR.Range("AA11:AA$frEnd").Formula = "=X11&Y11&Z11"
        $wsFR.Range("AC11:AC$frEnd").Formula = "=`"028/`"&T11&`"/310.`"&Utama!`$C`$18&`".`"&Utama!`$C`$20&`"/$tahunStr`""
        $wsFR.Range("AD11:AD$frEnd").Formula = "=`"028/`"&T11&`"/BAST.DIST/310.`"&Utama!`$C`$18&`".`"&Utama!`$C`$20&`"/$tahunStr`""

        $wsPers.Range("F13:F$pEnd").NumberFormat = "@"
        $wsPers.Range("I13:I$pEnd").NumberFormat = "dd/mm/yyyy"
        $wsPers.Range("J13:J$pEnd").NumberFormat = "@"
        if ($wsPers.Columns.Item("J").ColumnWidth -lt 30) { $wsPers.Columns.Item("J").ColumnWidth = 30 }
        $wsPers.Range("A13:A$pEnd").Formula = "=kode_lembaga"
        $wsPers.Range("B13:B$pEnd").Formula = "=namalembaga"
        $wsPers.Range("C13:C$pEnd").Formula = "=TRIWULAN_KE"
        Set-BulkValues $wsPers 13 4  $arrP_DEF
        Set-BulkValues $wsPers 13 9  $arrP_IN
        Set-BulkValues $wsPers 13 16 $arrP_PQR
        Set-BulkValues $wsPers 13 19 $arrP_SU
        $wsPers.Range("G13:G$pEnd").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $wsPers.Range("H13:H$pEnd").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $wsPers.Range("O13:O$pEnd").Formula = "=IF(L13=`"`",`"`",`$L13*`$N13)"
        $wsPers.Range("T13:T$pEnd").Formula = "=IFERROR(VLOOKUP(PERSEDIAAN!S13,'Kobar Aset Lancar'!`$A`$8:`$B`$493,2,FALSE),`"`")"
    }
    $wsFR.Range("AB11:AB1997").Formula = "=IFERROR(VLOOKUP(AA11,`$AQ`$12:`$AR`$420,2,FALSE),`"`")"

    # 4. Secondary operational sheets (PEMELIHARAAN, PAKAI HABIS NON PERSEDIAAN, PERJALANAN DINAS) - diisi hanya jika ada transaksi
    function Fill-OpsSheet($sheetName, $items, $hasDiluarCol) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("E13:F300").ClearContents()
        $ws.Range("I13:N300").ClearContents()
        if ($hasDiluarCol) {
            $ws.Range("P13:R300").ClearContents()
        } else {
            $ws.Range("P13:Q300").ClearContents()
        }

        $n = if ($null -eq $items) { 0 } else { $items.Count }
        if ($n -le 0) { return }

        $endR = 13 + $n - 1
        $arrDEF = New-Object 'object[,]' $n, 3
        $arrIN  = New-Object 'object[,]' $n, 6
        $tailCols = if ($hasDiluarCol) { 3 } else { 2 }
        $arrTail = New-Object 'object[,]' $n, $tailCols

        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arrDEF[$i, 0] = [double]$it.no
            $arrDEF[$i, 1] = [double]$it.no
            $arrDEF[$i, 2] = [string]$it.kode_rekening

            $arrIN[$i, 0] = [double]$it.tgl_serial
            $arrIN[$i, 1] = [string]$it.no_bukti
            $arrIN[$i, 2] = [string]$it.uraian
            $arrIN[$i, 3] = [double]$it.vol
            $arrIN[$i, 4] = [string]$it.satuan
            $arrIN[$i, 5] = [double]$it.harga_satuan

            $arrTail[$i, 0] = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            if ($hasDiluarCol) {
                $arrTail[$i, 1] = 0
                $arrTail[$i, 2] = [string]$it.keterangan
            } else {
                $arrTail[$i, 1] = [string]$it.keterangan
            }
        }

        $ws.Range("F13:F$endR").NumberFormat = "@"
        $ws.Range("I13:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J13:J$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        $ws.Range("A13:A$endR").Formula = "=kode_lembaga"
        $ws.Range("B13:B$endR").Formula = "=namalembaga"
        $ws.Range("C13:C$endR").Formula = "=TRIWULAN_KE"
        Set-BulkValues $ws 13 4  $arrDEF
        Set-BulkValues $ws 13 9  $arrIN
        Set-BulkValues $ws 13 16 $arrTail
        $ws.Range("G13:G$endR").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $ws.Range("H13:H$endR").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $ws.Range("O13:O$endR").Formula = "=`$L13*`$N13"
    }

    Fill-OpsSheet "PEMELIHARAAN"               $payload.pemeliharaanRows $true
    Fill-OpsSheet "PAKAI HABIS NON PERSEDIAAN" $payload.nonPersRows      $false
    Fill-OpsSheet "PERJALANAN DINAS"           $payload.perjalananRows   $false

    # 5. JASA
    $wsJasa = $wb.Worksheets.Item("JASA")
    $wsJasa.Range("E13:F300").ClearContents()
    $wsJasa.Range("I13:N300").ClearContents()
    $wsJasa.Range("P13:P300").ClearContents()
    $jRows = $payload.jasaRows
    $nJ = $jRows.Count
    if ($nJ -gt 0) {
        $jEnd = 13 + $nJ - 1
        $arrJ_DEF = New-Object 'object[,]' $nJ, 3
        $arrJ_IN  = New-Object 'object[,]' $nJ, 6
        for ($i = 0; $i -lt $nJ; $i++) {
            $j = $jRows[$i]
            $arrJ_DEF[$i, 0] = [double]$j.no
            $arrJ_DEF[$i, 1] = [double]$j.no
            $arrJ_DEF[$i, 2] = [string]$j.kode_rekening

            $arrJ_IN[$i, 0] = [double]$j.tgl_serial
            $arrJ_IN[$i, 1] = [string]$j.no_bukti
            $arrJ_IN[$i, 2] = [string]$j.uraian
            $arrJ_IN[$i, 3] = [double]$j.vol
            $arrJ_IN[$i, 4] = [string]$j.satuan
            $arrJ_IN[$i, 5] = [double]$j.harga_satuan
        }
        $wsJasa.Range("F13:F$jEnd").NumberFormat = "@"
        $wsJasa.Range("I13:I$jEnd").NumberFormat = "dd/mm/yyyy"
        $wsJasa.Range("J13:J$jEnd").NumberFormat = "@"
        if ($wsJasa.Columns.Item("J").ColumnWidth -lt 30) { $wsJasa.Columns.Item("J").ColumnWidth = 30 }
        $wsJasa.Range("A13:A$jEnd").Formula = "=kode_lembaga"
        $wsJasa.Range("B13:B$jEnd").Formula = "=namalembaga"
        $wsJasa.Range("C13:C$jEnd").Formula = "=TRIWULAN_KE"
        Set-BulkValues $wsJasa 13 4 $arrJ_DEF
        Set-BulkValues $wsJasa 13 9 $arrJ_IN
        $wsJasa.Range("G13:G$jEnd").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $wsJasa.Range("H13:H$jEnd").Formula = "=IFERROR(VLOOKUP(F13,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $wsJasa.Range("O13:O$jEnd").Formula = "=N13*L13"
    }

    # 6. KIB B & KIB E
    function Fill-KibB($sheetName, $items) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("E14:F200").ClearContents()
        $ws.Range("I14:J200").ClearContents()
        $ws.Range("L14:T200").ClearContents()
        $ws.Range("V14:Y200").ClearContents()
        $ws.Range("V102").ClearContents()
        $ws.Range("Z2002").ClearContents()
        try {
            $dv = $ws.Range("I14").Validation
            if ($dv.Type -eq 4) { $dv.Modify(4, 1, 1, "42005", "47848") }
        } catch {}

        $n = $items.Count
        if ($n -le 0) { return }
        $endR = 14 + $n - 1
        $arrDEF = New-Object 'object[,]' $n, 3
        $arrIJ  = New-Object 'object[,]' $n, 2
        $arrLT  = New-Object 'object[,]' $n, 9
        $arrVY  = New-Object 'object[,]' $n, 4
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arrDEF[$i, 0] = [double]$it.no
            $arrDEF[$i, 1] = [double]$it.no
            $arrDEF[$i, 2] = [string]$it.kode_rekening
            $arrIJ[$i, 0]  = [double]$it.tgl_serial
            $arrIJ[$i, 1]  = [string]$it.no_bukti
            $arrLT[$i, 0]  = [string]$it.uraian
            $arrLT[$i, 1]  = [string]$it.merk
            $arrLT[$i, 2]  = [string]$it.bahan
            $arrLT[$i, 3]  = [double]$it.tahun
            $arrLT[$i, 4]  = [string]$it.no_seri
            $arrLT[$i, 5]  = [string]$it.kondisi
            $arrLT[$i, 6]  = [double]$it.vol
            $arrLT[$i, 7]  = [string]$it.satuan
            $arrLT[$i, 8]  = [double]$it.harga_satuan
            $arrVY[$i, 0]  = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arrVY[$i, 1]  = 0
            $arrVY[$i, 2]  = [string]$it.keterangan
            $arrVY[$i, 3]  = [string]$it.jenis
        }
        $ws.Range("F14:F$endR").NumberFormat = "@"
        $ws.Range("I14:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J14:J$endR").NumberFormat = "@"
        $ws.Range("P14:P$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        $ws.Range("A14:A$endR").Formula = "=kode_lembaga"
        $ws.Range("B14:B$endR").Formula = "=namalembaga"
        $ws.Range("C14:C$endR").Formula = "=TRIWULAN_KE"
        Set-BulkValues $ws 14 4  $arrDEF
        Set-BulkValues $ws 14 9  $arrIJ
        Set-BulkValues $ws 14 12 $arrLT
        Set-BulkValues $ws 14 22 $arrVY
        $ws.Range("G14:G$endR").Formula = "=IFERROR(VLOOKUP(F14,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $ws.Range("H14:H$endR").Formula = "=IFERROR(VLOOKUP(F14,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $ws.Range("K14:K$endR").Formula = "=IFERROR(Y14,`"`")"
        $ws.Range("U14:U$endR").Formula = "=IFERROR(`$R14*`$T14,`"`")"
        $ws.Range("Z14:Z$endR").Formula = "=IFERROR(VLOOKUP(Y14,'Kobar Aset Tetap'!`$A`$8:`$B`$13351,2,FALSE),`"`")"
    }

    function Fill-KibE($sheetName, $items, $totalRow) {
        $ws = $wb.Worksheets.Item($sheetName)
        $ws.Range("E14:F200").ClearContents()
        $ws.Range("I14:J200").ClearContents()
        $ws.Range("L14:S200").ClearContents()
        $ws.Range("U14:X200").ClearContents()
        $ws.Range("Y$totalRow").ClearContents()
        try {
            $dv = $ws.Range("I14").Validation
            if ($dv.Type -eq 4) { $dv.Modify(4, 1, 1, "42005", "47848") }
        } catch {}

        $n = $items.Count
        if ($n -le 0) { return }
        $endR = 14 + $n - 1
        $arrDEF = New-Object 'object[,]' $n, 3
        $arrIJ  = New-Object 'object[,]' $n, 2
        $arrLS  = New-Object 'object[,]' $n, 8
        $arrUX  = New-Object 'object[,]' $n, 4
        for ($i = 0; $i -lt $n; $i++) {
            $it = $items[$i]
            $arrDEF[$i, 0] = [double]$it.no
            $arrDEF[$i, 1] = [double]$it.no
            $arrDEF[$i, 2] = [string]$it.kode_rekening
            $arrIJ[$i, 0]  = [double]$it.tgl_serial
            $arrIJ[$i, 1]  = [string]$it.no_bukti
            $arrLS[$i, 0]  = [string]$it.uraian
            $arrLS[$i, 1]  = [string]$it.judul
            $arrLS[$i, 2]  = [string]$it.pencipta
            $arrLS[$i, 3]  = [string]$it.bahan
            $arrLS[$i, 4]  = [string]$it.kondisi
            $arrLS[$i, 5]  = [double]$it.vol
            $arrLS[$i, 6]  = [string]$it.satuan
            $arrLS[$i, 7]  = [double]$it.harga_satuan
            $arrUX[$i, 0]  = if ($null -ne $it.jumlah_nota) { [double]$it.jumlah_nota } else { $null }
            $arrUX[$i, 1]  = 0
            $arrUX[$i, 2]  = [string]$it.keterangan
            $arrUX[$i, 3]  = [string]$it.jenis
        }
        $ws.Range("F14:F$endR").NumberFormat = "@"
        $ws.Range("I14:I$endR").NumberFormat = "dd/mm/yyyy"
        $ws.Range("J14:J$endR").NumberFormat = "@"
        if ($ws.Columns.Item("J").ColumnWidth -lt 30) { $ws.Columns.Item("J").ColumnWidth = 30 }
        $ws.Range("A14:A$endR").Formula = "=kode_lembaga"
        $ws.Range("B14:B$endR").Formula = "=namalembaga"
        $ws.Range("C14:C$endR").Formula = "=TRIWULAN_KE"
        Set-BulkValues $ws 14 4  $arrDEF
        Set-BulkValues $ws 14 9  $arrIJ
        Set-BulkValues $ws 14 12 $arrLS
        Set-BulkValues $ws 14 21 $arrUX
        $ws.Range("G14:G$endR").Formula = "=IFERROR(VLOOKUP(F14,'Kode Rekening Belanja'!`$A`$8:`$C`$238,2,FALSE),`"`")"
        $ws.Range("H14:H$endR").Formula = "=IFERROR(VLOOKUP(F14,'Kode Rekening Belanja'!`$A`$8:`$C`$238,3,FALSE),`"`")"
        $ws.Range("K14:K$endR").Formula = "=IFERROR(X14,`"`")"
        $ws.Range("T14:T$endR").Formula = "=IFERROR(`$Q14*`$S14,`"`")"
        $ws.Range("Y14:Y$endR").Formula = "=IFERROR(VLOOKUP(X14,'Kobar Aset Tetap'!`$A`$8:`$B`$13351,2,FALSE),`"`")"
    }

    Fill-KibB "KIB B KAPITALISASI"       $payload.kib.'KIB B KAPITALISASI'
    Fill-KibB "KIB B TIDAK KAPITALISASI" $payload.kib.'KIB B TIDAK KAPITALISASI'
    Fill-KibE "KIB E KAPITALISASI"       $payload.kib.'KIB E KAPITALISASI'       2002
    Fill-KibE "KIB E TIDAK KAPITALISASI" $payload.kib.'KIB E TIDAK KAPITALISASI' 11935

    # 7. Fix VERIFIKASI, MODAL, BARANG DAN JASA, COVER
    $wsV = $wb.Worksheets.Item("VERIFIKASI")
    $wsV.Range("A5").Formula  = "=`"SEMESTER KE : `"&Utama!C14&`" TAHUN $tahunStr`""
    $wsV.Range("B25").Value2  = "Foto Copy Arkas $tahunStr"
    $wsV.Range("B31").Formula = "=IFERROR(VLOOKUP(H6,'MODAL (2)'!`$C`$10:`$D`$1009,2,FALSE),0)"
    $wsV.Range("C31").Formula = "='KIB B KAPITALISASI'!U2002"
    $wsV.Range("D31").Formula = "=COUNTIF('KIB B KAPITALISASI'!V14:V2001,`">0`")"
    $wsV.Range("E31").Formula = "='KIB B KAPITALISASI'!V2002"
    $wsV.Range("F31").Formula = "='KIB B KAPITALISASI'!W2002"
    $wsV.Range("G31").Formula = "=B31-C31-F31"
    $wsV.Range("B38").Formula = "=IFERROR(VLOOKUP(H6,'MODAL (2)'!`$C`$10:`$F`$1009,4,FALSE),0)"
    $wsV.Range("D38").Formula = "=COUNTIF('KIB E KAPITALISASI'!U14:U2001,`">0`")"
    $wsV.Range("B45").Formula = "=IFERROR(VLOOKUP(H6,'MODAL (2)'!`$C`$10:`$E`$1009,3,FALSE),0)"
    $wsV.Range("D45").Formula = "=COUNTIF('KIB B TIDAK KAPITALISASI'!V14:V2001,`">0`")"
    $wsV.Range("B52").Formula = "=IFERROR(VLOOKUP(H6,'MODAL (2)'!`$C`$10:`$G`$1009,5,FALSE),0)"
    $wsV.Range("C52").Formula = "='KIB E TIDAK KAPITALISASI'!T11935"
    $wsV.Range("D52").Formula = "=COUNTIF('KIB E TIDAK KAPITALISASI'!U14:U11934,`">0`")"
    $wsV.Range("E52").Formula = "='KIB E TIDAK KAPITALISASI'!U11935"
    $wsV.Range("F52").Formula = "='KIB E TIDAK KAPITALISASI'!V11935"
    $wsV.Range("G52").Formula = "=B52-C52-F52"
    $wsV.Range("B58").Formula = "=IFERROR(VLOOKUP(H6,'BARANG DAN JASA (2)'!`$C`$10:`$H`$1014,6,FALSE),0)"
    $wsV.Range("D58").Formula = "=COUNTIF(PERSEDIAAN!P13:P2000,`">0`")"
    $wsV.Range("B64").Formula = "=IFERROR(VLOOKUP(H6,'BARANG DAN JASA (2)'!`$C`$10:`$Q`$1008,15,FALSE),0)"
    $wsV.Range("C64").Formula = "=PEMELIHARAAN!O2001"
    $wsV.Range("D64").Formula = "=COUNTIF(PEMELIHARAAN!P13:P2000,`">0`")"
    $wsV.Range("E64").Formula = "=PEMELIHARAAN!P2001"
    $wsV.Range("F64").Formula = "=PEMELIHARAAN!Q2001"
    $wsV.Range("G64").Formula = "=B64-C64-F64"
    $wsV.Range("B70").Formula = "=IFERROR(VLOOKUP(H6,'BARANG DAN JASA (2)'!`$C`$10:`$N`$1014,12,FALSE),0)"
    $wsV.Range("C70").Formula = "=JASA!O2001"
    $wsV.Range("D70").Formula = "=COUNTA(JASA!J13:J2000)"
    $wsV.Range("E70").Formula = "=JASA!O2001"
    $wsV.Range("F70").Value2  = 0
    $wsV.Range("G70").Formula = "=B70-C70-F70"
    $wsV.Range("B75").Formula = "=IFERROR(VLOOKUP(H6,'BARANG DAN JASA (2)'!`$C`$10:`$J`$1014,8,FALSE),0)"
    $wsV.Range("C75").Formula = "='PAKAI HABIS NON PERSEDIAAN'!O2001"
    $wsV.Range("D75").Formula = "=COUNTIF('PAKAI HABIS NON PERSEDIAAN'!P13:P2000,`">0`")"
    $wsV.Range("E75").Formula = "='PAKAI HABIS NON PERSEDIAAN'!P2001"
    $wsV.Range("F75").Value2  = 0
    $wsV.Range("G75").Formula = "=B75-C75-F75"
    $wsV.Range("B80").Formula = "=IFERROR(VLOOKUP(H6,'BARANG DAN JASA (2)'!`$C`$10:`$T`$1014,18,FALSE),0)"
    $wsV.Range("C80").Formula = "='PERJALANAN DINAS'!O2001"
    $wsV.Range("D80").Formula = "=COUNTIF('PERJALANAN DINAS'!P13:P2000,`">0`")"
    $wsV.Range("E80").Formula = "='PERJALANAN DINAS'!P2001"
    $wsV.Range("F80").Value2  = 0
    $wsV.Range("G80").Formula = "=B80-C80-F80"

    $wsModal = $wb.Worksheets.Item("MODAL")
    $wsModal.Range("A4").Formula  = "=CONCATENATE(`"REKAPITULASI RINCIAN BELANJA MODAL BOS SEMESTER `",Utama!C14,`" TAHUN $tahunStr`")"
    $wsModal.Range("D11").Formula = "='KIB B KAPITALISASI'!U2002"
    $wsModal.Range("E11").Formula = "='KIB B TIDAK KAPITALISASI'!U2002"
    $wsModal.Range("F11").Formula = "='KIB E KAPITALISASI'!T2002"
    $wsModal.Range("G11").Formula = "='KIB E TIDAK KAPITALISASI'!T11935"

    $wsBJ = $wb.Worksheets.Item("BARANG DAN JASA")
    $wsBJ.Range("A3").Formula  = "=CONCATENATE(`"REKAPITULASI KLASIFIKASI BELANJA BARANG DAN JASA BOS SEMESTER `",Utama!C14,`" TAHUN $tahunStr`")"
    $wsBJ.Range("D11").Formula = "=PERSEDIAAN!O2001"
    $wsBJ.Range("F11").Formula = "=SUMIFS(JASA!`$O`$13:`$O`$2000,JASA!`$G`$13:`$G`$2000,`"Belanja Jasa Kantor`")"
    $wsBJ.Range("G11").Formula = "=SUMIFS(JASA!`$O`$13:`$O`$2000,JASA!`$G`$13:`$G`$2000,`"Belanja Sewa`")"
    $wsBJ.Range("H11").Formula = "=SUMIFS(JASA!`$O`$13:`$O`$2000,JASA!`$G`$13:`$G`$2000,`"Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan`")"
    $wsBJ.Range("N11").Formula = "=SUM('PERJALANAN DINAS'!O13:O2000)"

    $wsCover = $wb.Worksheets.Item("COVER")
    $wsCover.Range("A6").Formula = "=`"SEMESTER KE : `"&TRIWULAN_KE&`" TAHUN $tahunStr`""

    # 8. FORM-1..9 dynamic safe links
    $fl = $payload.formLinks
    $wsF1 = $wb.Worksheets.Item("FORM-1")
    $wsF1.Range("AC2").ClearContents()
    $wsF1.Range("AE8:AE19").ClearContents()
    if ($nP -gt 0 -and $fl.item1) { $wsF1.Range("V19").Value2 = [double]$fl.item1 } else { $wsF1.Range("V19").ClearContents() }
    for ($r = 19; $r -le 33; $r += 2) {
        $rOut = $r + 1
        $wsF1.Range("B$r").Formula = "=IF(N(T$r)=0,`"`",IFERROR(VLOOKUP(T$r,'FILE REKON'!`$A`$11:`$B`$1997,2,FALSE),`"`"))"
        $wsF1.Range("G$r").Formula = "=IF(N(T$r)=0,`"`",IFERROR(VLOOKUP(T$r,'FILE REKON'!`$A`$11:`$AC`$1997,29,FALSE),`"`"))"
        $wsF1.Range("H$r").Formula = "=IF(N(T$r)=0,`"`",IFERROR(VLOOKUP(T$r,'FILE REKON'!`$A`$11:`$K`$1997,9,FALSE),0))"
        $wsF1.Range("I$r").Formula = "=IF(N(T$r)=0,`"`",IFERROR(VLOOKUP(T$r,'FILE REKON'!`$A`$11:`$K`$1997,11,FALSE),0))"
        $wsF1.Range("J$r").Formula = "=IF(H$r=`"`",0,N(H$r)*N(I$r))"

        $wsF1.Range("B$rOut").Formula = "=IF(N(T$rOut)=0,`"`",IFERROR(VLOOKUP(T$rOut,'FILE REKON'!`$A`$11:`$AG`$1997,33,FALSE),`"`"))"
        $wsF1.Range("K$rOut").Formula = "=IF(N(T$rOut)=0,`"`",IFERROR(VLOOKUP(T$rOut,'FILE REKON'!`$A`$11:`$AD`$1997,30,FALSE),`"`"))"
        $wsF1.Range("L$rOut").Formula = "=IF(H$r=`"`",0,H$r)"
        $wsF1.Range("M$rOut").Formula = "=IF(I$r=`"`",0,I$r)"
        $wsF1.Range("N$rOut").Formula = "=IF(L$rOut=`"`",0,N(L$rOut)*N(M$rOut))"
        $wsF1.Range("O$rOut").Formula = "=IF(N(T$rOut)=0,`"`",IFERROR(VLOOKUP(T$rOut,'FILE REKON'!`$A`$11:`$O`$1997,15,FALSE),`"`"))"
    }
    $wsF1.Range("E11").Formula = "=IF(N(T19)=0,`"`",IFERROR(VLOOKUP(T19,'FILE REKON'!`$A`$11:`$H`$1997,8,FALSE),`"`"))"
    $wsF1.Range("E12").Formula = "=IF(N(T19)=0,`"`",IFERROR(VLOOKUP(T19,'FILE REKON'!`$A`$11:`$R`$1997,18,FALSE),`"`"))"
    $wsF1.Range("M35").Formula = "=IF(N(I21)=0,N(I19),N(I21))"

    $wsF2 = $wb.Worksheets.Item("FORM-2")
    $wsF2.Range("R2:R12").ClearContents()
    $wsF2.Range("I25:I40").ClearContents()
    $wsF2.Range("N26").ClearContents()
    $listF2 = @($fl.bpuItems)
    for ($k = 0; $k -lt [Math]::Min(4, $listF2.Count); $k++) {
        $rowNum = 25 + $k
        $wsF2.Range("I$rowNum").Value2 = [double]$listF2[$k]
    }
    $wsF2.Range("A11").Formula = "=CONCATENATE(`"Nomor: 000.2.3.2/`",J27,`"/35.09.310.`",Utama!C18,`".`",Utama!C20,`"/2026`")".Replace("/2026", "/$tahunStr")
    $wsF2.Range("P25").Formula = "=CONCATENATE(`"028/`",L25,`"/310.`",Utama!C18,`".`",Utama!C20,`"/2026`")".Replace("/2026", "/$tahunStr")
    $wsF2.Range("M17").Formula = "=IFERROR(VLOOKUP(K17,'FILE REKON'!`$AI`$21:`$AJ`$32,2,FALSE),K17)"
    $wsF2.Range("A26:A67").Formula = "=IF(ISBLANK(I26),`"`",COUNTIF(`$I`$25,`">0`")+N(A25))"

    $wsF3 = $wb.Worksheets.Item("FORM-3")
    $wsF3.Range("A13").Formula = "=CONCATENATE(`"Nomor: 000.2.3.2/`",J27,`"/BAST.DIST/35.09.310.`",Utama!C18,`".`",Utama!C20,`"/2026`")".Replace("/2026", "/$tahunStr")
    $wsF3.Range("I30:I40").ClearContents()
    $wsF3.Range("I30").Formula = "=IF(N('FORM-2'!I28)=0,`"`",'FORM-2'!I28)"
    $wsF3.Range("M18").Formula = "=IFERROR(VLOOKUP(K18,'FILE REKON'!`$AF`$11:`$AH`$17,2,FALSE),K18)"
    $wsF3.Range("M19").Formula = "=IFERROR(VLOOKUP(K19,'FILE REKON'!`$AI`$21:`$AJ`$32,2,FALSE),K19)"
    $wsF3.Range("A28:A67").Formula = "=IF(N(I28)=0,`"`",COUNTIF(`$I`$27,`">0`")+N(A27))"
    $wsF3.Range("B27:B66").Formula = "=IF(N(I27)=0,`"`",IFERROR(VLOOKUP(I27,'FILE REKON'!`$A`$11:`$H`$1997,8,FALSE),`"`"))"
    $wsF3.Range("C27:C66").Formula = "=IF(N(I27)=0,`"`",IFERROR(VLOOKUP(I27,'FILE REKON'!`$A`$11:`$K`$1997,11,FALSE),0))"
    $wsF3.Range("D27:D66").Formula = "=IF(N(I27)=0,`"`",IFERROR(VLOOKUP(I27,'FILE REKON'!`$A`$11:`$J`$1997,10,FALSE),`"`"))"
    $wsF3.Range("E27:E66").Formula = "=IF(N(I27)=0,`"`",IFERROR(VLOOKUP(I27,'FILE REKON'!`$A`$11:`$I`$1997,9,FALSE),0))"
    $wsF3.Range("F27:F66").Formula = "=IF(N(I27)=0,`"`",N(C27)*N(E27))"

    $wsF4 = $wb.Worksheets.Item("FORM-4")
    $wsF4.Range("C17").Formula = "=Utama!C36"
    $wsF4.Range("A69").Formula = "=Utama!C36"
    $wsF4.Range("A70").Formula = "=`"NIP:`"&Utama!C38"
    $wsF4.Range("F69").Formula = "=Utama!C44"
    $wsF4.Range("F70").Formula = "=`"NIP:`"&Utama!C46"

    $wsF5 = $wb.Worksheets.Item("FORM-5")
    $wsF5.Range("R2:R11").ClearContents()
    $wsF5.Range("I17:I35").ClearContents()
    $wsF5.Range("I17").Formula = "=IF(ISBLANK('FORM-3'!I28),`"`",'FORM-3'!I28)"
    $wsF5.Range("I18").Formula = "=IF(ISBLANK('FORM-3'!I29),`"`",'FORM-3'!I29)"
    $wsF5.Range("I19").Formula = "=IF(ISBLANK('FORM-3'!I30),`"`",'FORM-3'!I30)"
    $wsF5.Range("A17:A58").Formula = "=IF(ISBLANK(I17),`"`",COUNTIF(`$I`$16,`">0`")+N(A16))"
    $wsF5.Range("B16:B58").Formula = "=IF(N(I16)=0,`"`",IFERROR(VLOOKUP(I16,'FILE REKON'!`$A`$9:`$H`$1997,8,FALSE),`"`"))"
    $wsF5.Range("D16:D58").Formula = "=IF(N(I16)=0,`"`",IFERROR(VLOOKUP(I16,'FILE REKON'!`$A`$9:`$I`$1997,9,FALSE),0))"
    $wsF5.Range("F16:F58").Formula = "=IF(N(I16)=0,`"`",IFERROR(VLOOKUP(I16,'FILE REKON'!`$A`$11:`$J`$1997,10,FALSE),`"`"))"

    $wsF6 = $wb.Worksheets.Item("FORM-6")
    $wsF6.Range("A11").Formula = "=CONCATENATE(`"Nomor: 000.2.3.2/`",J22,`"/SPPB/35.09.310.`",Utama!C18,`".`",Utama!C20,`"/2026`")".Replace("/2026", "/$tahunStr")
    $wsF6.Range("J13").Formula = "=IF(N(I23)=0,`"`",I23)"
    $wsF6.Range("K13").Formula = "=IF(N(J13)=0,`"`",IFERROR(VLOOKUP(J13,'FILE REKON'!`$A`$11:`$AB`$1997,28,FALSE),`"`"))"
    $wsF6.Range("L13").Formula = "=IF(N(J13)=0,`"`",IFERROR(VLOOKUP(J13,'FILE REKON'!`$A`$11:`$Y`$1997,25,FALSE),`"`"))"
    $wsF6.Range("K14").Formula = "=IF(N(J13)=0,`"`",IFERROR(VLOOKUP(J13,'FILE REKON'!`$A`$11:`$X`$1997,24,FALSE),`"`"))"
    $wsF6.Range("A24:A65").Formula = "=IF(N(I24)=0,`"`",COUNTIF(`$I`$23,`">0`")+N(A23))"
    $wsF6.Range("B23:B64").Formula = "=IF(N(I23)=0,`"`",IFERROR(VLOOKUP(I23,'FILE REKON'!`$A`$11:`$H`$1997,8,FALSE),`"`"))"
    $wsF6.Range("C23:C64").Formula = "=IF(N(I23)=0,`"`",IFERROR(VLOOKUP(I23,'FILE REKON'!`$A`$11:`$I`$1997,9,FALSE),0))"
    $wsF6.Range("E23:E64").Formula = "=IF(N(I23)=0,`"`",IFERROR(VLOOKUP(I23,'FILE REKON'!`$A`$11:`$K`$1997,11,FALSE),0))"
    $wsF6.Range("F23:F64").Formula = "=IF(N(I23)=0,`"`",N(C23)*N(E23))"

    $wsF9 = $wb.Worksheets.Item("FORM-9 KARTU BARANG")
    $wsF9.Range("K14:K18").ClearContents()
    if ($nP -gt 0 -and $fl.kartu1) {
        $wsF9.Range("I6").Value2  = [double]$fl.kartu1
        $wsF9.Range("K14").Value2 = [double]$fl.kartu1
        if ($fl.kartu2) { $wsF9.Range("K15").Value2 = [double]$fl.kartu2 }
    } else {
        $wsF9.Range("I6").ClearContents()
    }
    $wsF9.Range("L6").Formula = "=IF(N(`$I`$6)=0,`"`",IFERROR(VLOOKUP(`$I`$6,DATA2,18,FALSE),`"`"))"
    for ($r = 14; $r -le 22; $r += 2) {
        $rOut = $r + 1
        $wsF9.Range("B$r").Formula    = "=IF(N(I$r)=0,`"`",IFERROR(VLOOKUP(I$r,'FILE REKON'!`$A`$11:`$B`$1997,2,FALSE),`"`"))"
        $wsF9.Range("D$r").Formula    = "=IF(N(I$r)=0,0,IFERROR(VLOOKUP(I$r,'FILE REKON'!`$A`$11:`$K`$1997,9,FALSE),0))"
        $wsF9.Range("B$rOut").Formula = "=IF(N(I$rOut)=0,`"`",IFERROR(VLOOKUP(I$rOut,'FILE REKON'!`$A`$11:`$B`$1997,2,FALSE),`"`"))"
        $wsF9.Range("E$rOut").Formula = "=IF(N(I$rOut)=0,0,IFERROR(VLOOKUP(I$rOut,'FILE REKON'!`$A`$11:`$K`$1997,9,FALSE),0))"
        $wsF9.Range("F$rOut").Formula = "=IF(N(I$rOut)=0,0,N(D$r)-N(E$rOut))"
        $wsF9.Range("G$rOut").Formula = "=IF(N(I$rOut)=0,`"`",IFERROR(VLOOKUP(I$rOut,'FILE REKON'!`$A`$11:`$O`$1997,15,FALSE),`"`"))"
    }

    $wsF7 = $wb.Worksheets.Item("FORM-7 1 TH")
    $wsF7.Range("A11").Formula = "=CONCATENATE(`"nomor: 000.3.2.3/`",J25,`"/BASO/35.09.310.`",Utama!C18,`".`",Utama!C20,`"/2026`")".Replace("/2026", "/$tahunStr")
    $wsF7.Range("A13").Value2  = [string]$fl.basoSentence
    $wsF7.Range("C245").Formula = "=`"Kepala Sekolah `"&Utama!C8"

    $wsF8 = $wb.Worksheets.Item("FORM-8 1 TH")
    $wsF8.Range("A11").Value2 = [string]$fl.periodeLabel
    $wsF8.Range("A19:I230").ClearContents()
    $wsF8.Range("L19:L230").ClearContents()
    if ($nP -gt 0) {
        $arrF8_AC = New-Object 'object[,]' $nP, 3
        $arrF8_EF = New-Object 'object[,]' $nP, 2
        $arrF8_HI = New-Object 'object[,]' $nP, 2
        for ($i = 0; $i -lt $nP; $i++) {
            $p = $pRows[$i]
            $arrF8_AC[$i, 0] = [double]$p.no
            $arrF8_AC[$i, 1] = [string]$p.kode_barang
            $arrF8_AC[$i, 2] = [string]$p.uraian
            $arrF8_EF[$i, 0] = 0
            $arrF8_EF[$i, 1] = 0
            $arrF8_HI[$i, 0] = [double]$p.vol
            $arrF8_HI[$i, 1] = [double]$p.harga_satuan
        }
        $f8End = 19 + $nP - 1
        $wsF8.Range("B19:B$f8End").NumberFormat = "@"
        Set-BulkValues $wsF8 19 1 $arrF8_AC
        Set-BulkValues $wsF8 19 5 $arrF8_EF
        Set-BulkValues $wsF8 19 8 $arrF8_HI
        $wsF8.Range("G19:G$f8End").Formula = "=E19*F19"
        $wsF8.Range("J19:J$f8End").Formula = "=H19*I19"
        $wsF8.Range("K19:K$f8End").Formula = "=H19-N19"
        $wsF8.Range("L19:L$f8End").Formula = "=I19"
        $wsF8.Range("M19:M$f8End").Formula = "=K19*L19"
        # Note: N19 holds remaining stock (sisa_vol), O19 unit price, P19 total remaining
        for ($i = 0; $i -lt $nP; $i++) {
            $rNum = 19 + $i
            $wsF8.Range("N$rNum").Value2 = [double]$pRows[$i].sisa_vol
            $wsF8.Range("K$rNum").Formula = "=H$rNum-N$rNum"
        }
        $wsF8.Range("O19:O$f8End").Formula = "=I19"
        $wsF8.Range("P19:P$f8End").Formula = "=N19*O19"
    }
    $wsF8.Range("E231").Formula = "=SUM(E19:E230)"
    $wsF8.Range("G231").Formula = "=SUM(G19:G230)"
    $wsF8.Range("H231").Formula = "=SUM(H19:H230)"
    $wsF8.Range("I231").ClearContents()
    $wsF8.Range("J231").Formula = "=SUM(J19:J230)"
    $wsF8.Range("K231").Formula = "=SUM(K19:K230)"
    $wsF8.Range("L231").ClearContents()
    $wsF8.Range("M231").Formula = "=SUM(M19:M230)"
    $wsF8.Range("N231").Formula = "=SUM(N19:N230)"
    $wsF8.Range("O231").ClearContents()
    $wsF8.Range("P231").Formula = "=SUM(P19:P230)"

    $excel.Calculation = -4105 # xlCalculationAutomatic
    $excel.Calculate()

    # Fallback static Kode Barang only if VLOOKUP returned empty while app has kode_barang / kode_aset
    if ($nP -gt 0) {
        for ($i = 0; $i -lt $nP; $i++) {
            $kb = [string]$pRows[$i].kode_barang
            if ($kb) {
                $rNum = 13 + $i
                if ([string]::IsNullOrWhiteSpace([string]$wsPers.Range("T$rNum").Value2)) {
                    $wsPers.Range("T$rNum").NumberFormat = "@"
                    $wsPers.Range("T$rNum").Value2 = $kb
                }
            }
        }
    }
    foreach ($kibCfg in @(
        @{ Sheet = "KIB B KAPITALISASI"; Items = $payload.kib.'KIB B KAPITALISASI'; Col = "Z" },
        @{ Sheet = "KIB B TIDAK KAPITALISASI"; Items = $payload.kib.'KIB B TIDAK KAPITALISASI'; Col = "Z" },
        @{ Sheet = "KIB E KAPITALISASI"; Items = $payload.kib.'KIB E KAPITALISASI'; Col = "Y" },
        @{ Sheet = "KIB E TIDAK KAPITALISASI"; Items = $payload.kib.'KIB E TIDAK KAPITALISASI'; Col = "Y" }
    )) {
        $kItems = $kibCfg.Items
        if ($kItems -and $kItems.Count -gt 0) {
            $wsK = $wb.Worksheets.Item($kibCfg.Sheet)
            $colL = $kibCfg.Col
            for ($i = 0; $i -lt $kItems.Count; $i++) {
                $ka = [string]$kItems[$i].kode_aset
                if ($ka) {
                    $rNum = 14 + $i
                    if ([string]::IsNullOrWhiteSpace([string]$wsK.Range("$colL$rNum").Value2)) {
                        $wsK.Range("$colL$rNum").NumberFormat = "@"
                        $wsK.Range("$colL$rNum").Value2 = $ka
                    }
                }
            }
        }
    }

    # 9. Repair broken shape & cell hyperlinks (e.g. FORM-7 -> FORM-7 1 TH, Print_Area/Print_Titles -> A1, FORM 4 -> FORM-4)
    function Repair-SubAddress($sub, $shapeText) {
        $s = [string]$sub
        if ($shapeText -match '^\s*FORM\s*4\s*$') { return "'FORM-4'!A1" }
        if ([string]::IsNullOrWhiteSpace($s)) { return $s }
        $s = $s -replace "'?FORM-7'?!", "'FORM-7 1 TH'!"
        $s = $s -replace "'?FORM-8'?!", "'FORM-8 1 TH'!"
        $s = $s -replace "!(Print_Area|Print_Titles)$", "!A1"
        return $s
    }
    foreach ($wsAny in $wb.Worksheets) {
        foreach ($sh in $wsAny.Shapes) {
            try {
                $hl = $sh.Hyperlink
                $oldSub = [string]$hl.SubAddress
                $txt = ""
                try { $txt = ($sh.TextFrame2.TextRange.Text -replace '\s+', ' ').Trim() } catch { try { $txt = ($sh.TextFrame.Characters().Text -replace '\s+', ' ').Trim() } catch {} }
                $newSub = Repair-SubAddress $oldSub $txt
                if ($newSub -and $newSub -ne $oldSub) {
                    $hl.SubAddress = $newSub
                }
            } catch {}
        }
        foreach ($chl in $wsAny.Hyperlinks) {
            try {
                $oldSub = [string]$chl.SubAddress
                $newSub = Repair-SubAddress $oldSub ""
                if ($newSub -and $newSub -ne $oldSub) {
                    $chl.SubAddress = $newSub
                }
            } catch {}
        }
    }

    $wb.Save()
    Write-Host "EXPORT_OK:$OutXlsx"
}
finally {
    if ($wb) { try { $wb.Close($false) } catch {}; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) | Out-Null }
    if ($excel) { try { $excel.Quit() } catch {}; [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null }
}
[Environment]::Exit(0)
