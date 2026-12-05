# Kontrollerar behörighetskraven för alla program i appen mot Skolverkets öppna
# databas Susa-navet (uppgifterna kommer från lärosätena via UHR) och sparar:
#   krav-live.json   – aktuella krav per anmälningskod
#   krav-feed.json   – logg över krav som har ändrats
#   krav-models.json – cache: behörighetstexter som redan hämtats
# Körs av GitHub Actions (.github/workflows/krav.yml) men går också att köra lokalt:
#   powershell -ExecutionPolicy Bypass -File tools/check-krav.ps1
# Fungerar i Windows PowerShell 5.1 och PowerShell 7.

param([string]$Root = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$Base = 'https://api.skolverket.se/susa-navet/emil3'
$LiveFile = Join-Path $Root 'krav-live.json'
$FeedFile = Join-Path $Root 'krav-feed.json'
$ModelFile = Join-Path $Root 'krav-models.json'
$Utf8 = New-Object System.Text.UTF8Encoding $false
$now = (Get-Date).ToUniversalTime()
$today = $now.ToString('yyyy-MM-dd')

function Get-Text([string]$url) {
  for ($try = 1; $try -le 4; $try++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 180 $url
      return [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())   # API:t anger ingen teckenkodning – det är UTF-8
    } catch {
      if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return $null }
      Write-Host "  försök $try misslyckades ($url): $($_.Exception.Message)"; Start-Sleep -Seconds (10 * $try)
    }
  }
  throw "Kunde inte hämta $url – avbryter utan att spara något."
}
function ConvertTo-JsonString([string]$s) {
  if ($null -eq $s) { return 'null' }
  $sb = New-Object System.Text.StringBuilder; [void]$sb.Append('"')
  foreach ($ch in $s.ToCharArray()) {
    switch ($ch) { '"' { [void]$sb.Append('\"') } '\' { [void]$sb.Append('\\') } "`n" { [void]$sb.Append('\n') } "`r" { } "`t" { [void]$sb.Append(' ') }
      default { if ([int]$ch -lt 32) { [void]$sb.Append(' ') } else { [void]$sb.Append($ch) } } }
  }
  [void]$sb.Append('"'); return $sb.ToString()
}
function ConvertTo-JsonArr($a) { if ($null -eq $a) { return 'null' }; return '[' + ((@($a) | ForEach-Object { '"' + $_ + '"' }) -join ',') + ']' }

# ---- 1. Vilka program finns i appen (och från vilken termin)? ---------------
# data-uhr.js: termin HT 2026 -> 20262. data.js: exempeldata från HT 2025 -> 20252.
$want = @{}   # kod -> lista med terminskoder där koden gäller
foreach ($f in @(@('data-uhr.js', '20262'), @('data.js', '20252'))) {
  $t = [IO.File]::ReadAllText((Join-Path $Root $f[0]))
  foreach ($m in [regex]::Matches($t, '\[\s*[''"]([A-Z]+-[A-Z0-9]+)[''"]')) {
    $k = $m.Groups[1].Value; if (-not $want.ContainsKey($k)) { $want[$k] = @() }; $want[$k] += $f[1]
  }
}
Write-Host "Program i appen: $($want.Count)"

# ---- 2. Hämta alla högskoleutbildningstillfällen ----------------------------
# Id: e.uoh.<lärosäte>.<programkod>.<anmälningskod>.<termin>, t.ex. e.uoh.gu.s1eur.76007.20262.
# Anmälningskoder återanvänds mellan terminer – därför matchas koden bara inom rätt termin.
$kodProg = @{}  # kod -> "gu.s1eur"
$progEv = @{}   # "gu.s1eur" -> @{ termin -> @{ term; model; edu } }
$page = 0; $pages = 1
while ($page -lt $pages) {
  $txt = Get-Text "$Base/educationEvents?schoolType=HS&size=200&page=$page"
  if ($page -eq 0) {
    $tp = [regex]::Match($txt, '"totalPages":(\d+)'); if (-not $tp.Success) { throw 'Oväntat svar från API:t.' }
    $pages = [int]$tp.Groups[1].Value; Write-Host "Sidor att hämta: $pages"
  }
  $chunks = $txt -split '\{"id":"e\.'
  for ($i = 1; $i -lt $chunks.Count; $i++) {
    $c = $chunks[$i]
    if ($c -notmatch '^uoh\.([^"]+)"') { continue }
    $parts = $Matches[1].Split('.'); if ($parts.Count -ne 4) { continue }
    if ($c -notmatch '"status":"ACTIVE"') { continue }
    $prog = ($parts[0] + '.' + $parts[1]).ToLower(); $kod = ($parts[0] + '-' + $parts[2]).ToUpper(); $term = $parts[3]
    if ($want.ContainsKey($kod) -and $want[$kod] -contains $term) { $kodProg[$kod] = $prog }
    $model = '?'                                                       # ingen modell angiven – kraven står bara i texten
    $mm = [regex]::Match($c, '"eligibilityModelSB": \{([^}]*)\}')
    if ($mm.Success) {
      $v = [regex]::Match($mm.Groups[1].Value, '"value": "([^"]*)"')
      if ($v.Success -and $v.Groups[1].Value.Trim()) { $model = $v.Groups[1].Value.Trim() } elseif ($mm.Groups[1].Value -match '"useNoModel": true') { $model = '-' }
    }
    $edu = [regex]::Match($c, '"education": "([^"]+)"').Groups[1].Value
    if (-not $progEv.ContainsKey($prog)) { $progEv[$prog] = @{} }
    $prev = $progEv[$prog][$term]
    if (-not $prev -or ($prev.model -eq '?' -and $model -ne '?')) { $progEv[$prog][$term] = @{ term = $term; model = $model; edu = $edu } }
  }
  $page++
  if ($page % 25 -eq 0) { Write-Host "  … $page / $pages sidor" }
}
Write-Host "Hittade $($kodProg.Count) av appens program."
if ($kodProg.Count -lt 500) { throw "Misstänkt få träffar ($($kodProg.Count)) – sparar inget." }

# ---- 3. Tolka kraven ------------------------------------------------------------
# a) UHR:s kodade modeller, t.ex. UHR25.FY2KE1MA3C/D -> Fy2 Ke1 Ma3c
$TokenMap = @{ EN6 = 'En6'; EN7 = 'En7'; MA2 = 'Ma2'; MA3 = 'Ma3b'; MA3C = 'Ma3c'; MA4 = 'Ma4'; MA5 = 'Ma5'
  FY1 = 'Fy1'; FY2 = 'Fy2'; KE1 = 'Ke1'; KE2 = 'Ke2'; BI1 = 'Bi1'; BI2 = 'Bi2'; SH1 = 'Sh1b'; HI1 = 'Hi1b'
  NK1 = 'Nk1b'; NK2 = 'Nk2'; SV3 = 'Sv3' }
function ConvertFrom-UhrModel([string]$m) {
  if ($m -notmatch '^UHR(25)?\.([A-Z0-9/\-]+)$') { return $null }
  $body = $Matches[2] -replace '-E$', '' -replace '/[A-Z]$', ''
  if ([regex]::Replace($body, '[A-Z]{2}\d[A-Z]?', '') -ne '') { return $null }
  $out = @()
  foreach ($t in [regex]::Matches($body, '([A-Z]{2}\d[A-Z]?)')) { $k = $t.Groups[1].Value; if (-not $TokenMap.ContainsKey($k)) { return $null }; $out += $TokenMap[$k] }
  return , @($out | Sort-Object -Unique)
}
# b) Text, t.ex. "Grundläggande behörighet + Matematik 2a eller 2b eller 2c, Naturkunskap 2, Samhällskunskap 1b eller 1a1 + 1a2. Eller: …"
#    Allt som inte känns igen ger $null – då visar appen inga tolkade krav i stället för att gissa.
function ConvertFrom-KravText([string]$s) {
  if (-not $s) { return $null }
  $s = ($s -replace '\\n', ' ' -replace '\s+', ' ').Trim()
  $s = ($s -csplit 'Eller:|\. Eller ')[0]                              # bara Gy11-delen (Gy25-varianten står efter "Eller:")
  $s = $s -replace '^Grundläggande behörighet för grundnivå', 'Grundläggande behörighet' -replace '\s*\(eller motsvarande[^)]*\)', ''
  $s = $s -replace '^(Grundläggande behörighet)\s*[.+]?\s*(Dessutom krävs|Det behövs också)\s*:?\s*', '$1 + '
  if ($s -notmatch '^Grundläggande behörighet\s*(\+|samt|och)?\s*(.*)$') { return $null }
  $rest = $Matches[2].Trim()
  if ($rest -match '^\.?$') { return , @() }                           # bara grundläggande behörighet
  if ($rest -match '^\.') { return $null }                             # fler meningar – osäkert
  $rest = ($rest -split '\.\s')[0].Trim().TrimEnd('.').Trim()          # första meningen (resten är ofta undantag)
  # Gamla kursbetyg som alternativ ("Matematik 4/Matematik E", "Matematik 4 eller Matematik D", "3c/D") stryks.
  $rest = $rest -creplace '\s*(/|\beller)\s*(Matematik\s+)?[A-E]\b', '' -creplace '(?<=\d[abc]?)\s*/\s*(Matematik\s+)?(?=\d)', ' eller ' -creplace 'eller Matematik (?=\d)', 'eller '
  $rest = $rest -creplace '(Naturkunskap|Samhällskunskap|Historia) 1b (eller|alternativt) \1 1a1', '$1 1b eller 1a1' -creplace '\balternativt\b', 'eller'
  if (-not $rest) { return , @() }
  $out = @()
  foreach ($item in ($rest -csplit ',\s*|\s+och\s+(?=[A-ZÅÄÖ])')) {
    $x = $item.Trim().ToLower() -replace '\s*\+\s*', '+'
    if (-not $x) { continue }
    $tok = switch -Regex ($x) {
      '^matematik 2a eller 2b eller 2c$|^matematik 2[abc]?$' { 'Ma2'; break }
      '^(antingen )?matematik 3b eller 3c$|^matematik 3b$' { 'Ma3b'; break }
      '^matematik 3c$' { 'Ma3c'; break }
      '^matematik 4$' { 'Ma4'; break }
      '^matematik 5$' { 'Ma5'; break }
      '^engelska 6$' { 'En6'; break }
      '^engelska 7$' { 'En7'; break }
      '^svenska 3( eller svenska som andraspråk 3)?$' { 'Sv3'; break }
      '^fysik 1a( eller (fysik )?1b1\+1b2)?$|^fysik 1$' { 'Fy1'; break }
      '^fysik 2$' { 'Fy2'; break }
      '^kemi 1$' { 'Ke1'; break }
      '^kemi 2$' { 'Ke2'; break }
      '^biologi 1$' { 'Bi1'; break }
      '^biologi 2$' { 'Bi2'; break }
      '^naturkunskap 1b( eller 1a1\+1a2)?$' { 'Nk1b'; break }
      '^naturkunskap 2$' { 'Nk2'; break }
      '^samhällskunskap 1b( eller 1a1\+1a2)?$' { 'Sh1b'; break }
      '^historia 1b( eller 1a1\+1a2)?$' { 'Hi1b'; break }
      '^idrott och hälsa 1$' { 'Idh1'; break }
      '^moderna språk 3$' { 'ML3'; break }
      default { $null }
    }
    if (-not $tok) { return $null }
    $out += $tok
  }
  return , @($out | Sort-Object -Unique)
}

# Cache med behörighetstexter. YE.* och UHR.* är nationella modeller, övriga namn gäller per lärosäte,
# och utbildningar utan modell har en egen text (nyckel = utbildningens id).
$models = @{}
if (Test-Path $ModelFile) {
  $mj = [IO.File]::ReadAllText($ModelFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
  foreach ($p in $mj.PSObject.Properties) { $models[$p.Name] = $p.Value }
}
function Get-ModelKey([string]$prog, [string]$model, [string]$edu) {
  if ($model -eq '-' -or $model -eq '?') { return $edu }
  if ($model -match '^(YE|UHR)') { return $model }
  return $prog.Split('.')[0] + '|' + $model
}

$fetched = 0
$live = [ordered]@{}
foreach ($kod in ($kodProg.Keys | Sort-Object)) {
  $prog = $kodProg[$kod]; $evs = $progEv[$prog]; if (-not $evs) { continue }
  # Terminen appen visar om den finns, annars den senaste som lärosätet lagt in.
  $tk = @($want[$kod] | Where-Object { $evs.ContainsKey($_) })
  $ev = if ($tk.Count) { $evs[$tk[0]] } else { $evs[($evs.Keys | Sort-Object | Select-Object -Last 1)] }
  $krav = ConvertFrom-UhrModel $ev.model; $text = $null
  if ($null -eq $krav -and $ev.edu) {
    $key = Get-ModelKey $prog $ev.model $ev.edu
    $cached = $models[$key]
    if (-not $cached -or ([string]$cached.d -lt $now.AddDays(-30).ToString('yyyy-MM-dd') -and $fetched -lt 300)) {
      $j = Get-Text "$Base/educationInfos/$($ev.edu)"; $fetched++
      $raw = if ($j) { [regex]::Match($j, '"eligibility": \{"strings": \[\{"lang": "swe", "value": "((?:[^"\\]|\\.)*)"').Groups[1].Value } else { '' }
      $raw = ($raw -replace '\\n', ' ' -replace '\\"', '"' -replace '\s+', ' ').Trim()
      $cached = [pscustomobject]@{ t = $(if ($raw.Length -gt 600) { $raw.Substring(0, 600) + '…' } else { $raw }); d = $today }
      $models[$key] = $cached
      if ($fetched % 100 -eq 0) { Write-Host "  … $fetched texter hämtade" }
    }
    $k = ConvertFrom-KravText ([string]$cached.t)                       # tolkas om varje gång, så bättre tolkning slår igenom direkt
    if ($null -ne $k) { $krav = @($k) } elseif ($cached.t) { $text = [string]$cached.t }
  }
  if ($null -eq $krav -and -not $text) { continue }                     # inget att visa
  $term = if ($ev.term -match '^(\d{4})([12])$') { @('VT', 'HT')[[int]$Matches[2] - 1] + ' ' + $Matches[1] } else { $ev.term }
  $live[$kod] = @{ krav = $krav; model = $ev.model; term = $term; text = $text }
}
$parsed = @($live.Values | Where-Object { $null -ne $_.krav }).Count
Write-Host "Krav tolkade för $parsed av $($live.Count) program (hämtade $fetched nya texter)."

# ---- 4. Jämför med förra körningen ------------------------------------------
$old = @{}; $oldChecked = ''
if (Test-Path $LiveFile) {
  $oj = [IO.File]::ReadAllText($LiveFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
  $oldChecked = [string]$oj.checked
  foreach ($p in $oj.programs.PSObject.Properties) { $old[$p.Name] = $p.Value }
}
$changes = @()
$structChanged = $old.Count -ne $live.Count
foreach ($kod in $live.Keys) {
  $n = $live[$kod]
  if (-not $old.ContainsKey($kod)) { $structChanged = $true; continue }
  $o = $old[$kod]
  $oKrav = if ($null -eq $o[0]) { $null } else { @($o[0]) }
  if ((ConvertTo-JsonArr $oKrav) -ne (ConvertTo-JsonArr $n.krav) -or [string]$o[1] -ne $n.model -or [string]$o[2] -ne $n.term -or [string]$o[3] -ne [string]$n.text) { $structChanged = $true }
  if ($null -eq $oKrav -or $null -eq $n.krav) { continue }
  # Bara verkliga ändringar hos lärosätet räknas: samma modell + termin men nya krav, eller ny modell/termin.
  if (((@($oKrav) | Sort-Object) -join ' ') -ne ((@($n.krav) | Sort-Object) -join ' ') -and ([string]$o[1] -ne $n.model -or [string]$o[2] -ne $n.term -or $n.model -match '^[-?]$')) {
    $changes += '{"d":"' + $today + '","kod":"' + $kod + '","from":' + (ConvertTo-JsonArr $oKrav) + ',"to":' + (ConvertTo-JsonArr $n.krav) + ',"term":' + (ConvertTo-JsonString $n.term) + ',"model":' + (ConvertTo-JsonString $n.model) + '}'
  }
}
Write-Host "Ändrade krav sedan förra körningen: $($changes.Count)"

# Textcachen sparas alltid (den sparar anrop nästa gång).
$ms = New-Object System.Text.StringBuilder; [void]$ms.Append('{'); $first = $true
foreach ($k in ($models.Keys | Sort-Object)) {
  $v = $models[$k]; if (-not $first) { [void]$ms.Append(',') }; $first = $false
  [void]$ms.Append("`n" + (ConvertTo-JsonString $k) + ':{"t":' + (ConvertTo-JsonString ([string]$v.t)) + ',"d":"' + $v.d + '"}')
}
[void]$ms.Append("`n}`n"); [IO.File]::WriteAllText($ModelFile, $ms.ToString(), $Utf8)

# Skriv bara om något ändrats, eller en gång per dygn (för "senast kontrollerad").
if (-not $structChanged -and $oldChecked.StartsWith($today)) { Write-Host 'Inget nytt – krav-live.json lämnas orörd.'; exit 0 }

# ---- 5. Spara -----------------------------------------------------------------
$sb = New-Object System.Text.StringBuilder
[void]$sb.Append('{"checked":"' + $now.ToString('yyyy-MM-ddTHH:mm:ssZ') + '","source":"Skolverket Susa-navet (uppgifter från lärosätena via UHR)","programs":{')
$first = $true
foreach ($kod in $live.Keys) {
  $n = $live[$kod]; if (-not $first) { [void]$sb.Append(',') }; $first = $false
  [void]$sb.Append("`n" + '"' + $kod + '":[' + (ConvertTo-JsonArr $n.krav) + ',' + (ConvertTo-JsonString $n.model) + ',' + (ConvertTo-JsonString $n.term) + $(if ($n.text) { ',' + (ConvertTo-JsonString $n.text) } else { '' }) + ']')
}
[void]$sb.Append("`n}}`n")
[IO.File]::WriteAllText($LiveFile, $sb.ToString(), $Utf8)

$feed = @($changes)
if (Test-Path $FeedFile) { foreach ($m in [regex]::Matches([IO.File]::ReadAllText($FeedFile, [Text.Encoding]::UTF8), '\{"d":[^}]*\}')) { $feed += $m.Value } }
$feed = @($feed | Select-Object -First 300)
[IO.File]::WriteAllText($FeedFile, '{"changes":[' + "`n" + ($feed -join ",`n") + "`n]}`n", $Utf8)
Write-Host "Sparade krav-live.json, krav-feed.json och krav-models.json."
