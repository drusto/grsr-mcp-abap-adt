# SAP Package UML Export

Diese Erweiterung ermöglicht es, aus einem SAP-Paket alle Klassen zu exportieren und automatisch ein UML-Diagramm zu generieren.

## Features

- **Rekursiver Paket-Export**: Liest alle Unterpakete und deren Klassen aus
- **Klassenexport**: Speichert jede Klasse als separate `.abap` Datei
- **PlantUML-Generierung**: Erstellt automatisch ein UML-Klassendiagramm
- **MCP-Integration**: Lädt gespeicherte UML-Diagramme über das MCP-Tool

## Verwendung

### 1. Paket exportieren (Standalone, ohne MCP)

Das Export-Script läuft unabhängig vom MCP-Server und kommuniziert direkt mit dem SAP-System.

```bash
# Projekt bauen
npm run build

# Paket exportieren
npm run export-package <PAKETNAME> [AUSGABEVERZEICHNIS]

# Beispiel
npm run export-package Z_MY_PACKAGE ./output
```

Wenn kein Ausgabeverzeichnis angegeben wird, wird `./sap-exports/<PAKETNAME>` verwendet.

### 2. Ausgabestruktur

Nach dem Export wird folgende Struktur erstellt:

```
sap-exports/
└── Z_MY_PACKAGE/
    ├── classes/
    │   ├── ZCL_CLASS1.abap
    │   ├── ZCL_CLASS2.abap
    │   └── ZIF_INTERFACE1.abap
    ├── uml/
    │   └── Z_MY_PACKAGE_uml.puml
    └── metadata.json
```

**Dateien:**
- `classes/`: Alle exportierten Klassen als `.abap` Dateien
- `uml/*.puml`: PlantUML-Diagramm des Pakets
- `metadata.json`: Metadaten über den Export (Datum, Klassenliste, etc.)

### 3. UML-Diagramm anzeigen

Das generierte PlantUML-Diagramm kann mit verschiedenen Tools visualisiert werden:

#### Online PlantUML-Editor
1. Öffne [PlantUML Online Server](http://www.plantuml.com/plantuml/uml/)
2. Kopiere den Inhalt der `.puml` Datei
3. Das Diagramm wird automatisch gerendert

#### VS Code Extension
1. Installiere die "PlantUML" Extension
2. Öffne die `.puml` Datei
3. Drücke `Alt + D` für Vorschau

#### Command Line (mit PlantUML installiert)
```bash
java -jar plantuml.jar sap-exports/Z_MY_PACKAGE/uml/Z_MY_PACKAGE_uml.puml
```

### 4. UML-Diagramm über MCP abrufen

Nach dem Export kann das UML-Diagramm über das MCP-Tool abgerufen werden:

**Tool:** `GetUMLDiagram`

**Parameter:**
- `package_name` (required): Name des SAP-Pakets
- `base_dir` (optional): Basisverzeichnis der Exports (Standard: `./sap-exports`)

**Beispiel:**
```json
{
  "name": "GetUMLDiagram",
  "arguments": {
    "package_name": "Z_MY_PACKAGE"
  }
}
```

**Rückgabe:**
```json
{
  "package": "Z_MY_PACKAGE",
  "umlDiagram": "@startuml\n...",
  "metadata": {
    "package": "Z_MY_PACKAGE",
    "exportDate": "2025-01-22T...",
    "classCount": 5,
    "classes": [...]
  },
  "filePath": "/path/to/sap-exports/Z_MY_PACKAGE/uml/Z_MY_PACKAGE_uml.puml"
}
```

## PlantUML-Diagramm Features

Das generierte UML-Diagramm enthält:

### Klassendetails
- **Attribute**: Mit Sichtbarkeit (+/-/#) und Typ
- **Methoden**: Mit Sichtbarkeit (+/-/#)
- **Statische Elemente**: Markiert mit `{static}`

### Beziehungen
- **Vererbung** (`<|--`): Aus `INHERITING FROM` erkannt
- **Interface-Implementierung** (`<|..`): Aus `INTERFACES` erkannt
- **Assoziationen** (`-->`): Aus `TYPE REF TO` erkannt

### Beispiel PlantUML-Ausgabe

```plantuml
@startuml
title Package: Z_MY_PACKAGE

class ZCL_PARENT {
  + attribute1: string
  - attribute2: int
  + method1()
  # method2()
}

class ZCL_CHILD {
  + childAttribute: string
  + childMethod()
}

interface ZIF_MY_INTERFACE {
  + interfaceMethod()
}

ZCL_PARENT <|-- ZCL_CHILD
ZIF_MY_INTERFACE <|.. ZCL_CHILD
ZCL_CHILD --> ZCL_HELPER

@enduml
```

## Konfiguration

Das Export-Script verwendet die gleiche `.env` Konfiguration wie der MCP-Server:

```env
SAP_URL=https://your-sap-system.com:8000
SAP_USERNAME=your_username
SAP_PASSWORD=your_password
SAP_CLIENT=100
```

## Hinweise

- **Token-Effizienz**: Der Export läuft komplett außerhalb des MCP-Servers und verbraucht keine MCP-Tokens
- **Große Pakete**: Bei sehr großen Paketen kann der Export einige Minuten dauern
- **Berechtigungen**: Der SAP-Benutzer benötigt Lesezugriff auf die Pakete und Klassen
- **Rekursion**: Alle Unterpakete werden automatisch durchsucht
- **Fehlerbehandlung**: Klassen, die nicht geladen werden können, werden übersprungen

## Workflow-Beispiel

```bash
# 1. Projekt bauen
npm run build

# 2. Paket exportieren
npm run export-package Z_MY_PACKAGE

# 3. UML-Diagramm anzeigen (z.B. in VS Code)
code sap-exports/Z_MY_PACKAGE/uml/Z_MY_PACKAGE_uml.puml

# 4. MCP-Server starten (in separatem Terminal)
npm run start

# 5. Über MCP-Client das UML-Diagramm abrufen
# Tool: GetUMLDiagram
# Arguments: { "package_name": "Z_MY_PACKAGE" }
```

## Troubleshooting

### Export schlägt fehl
- Prüfe die `.env` Konfiguration
- Stelle sicher, dass der SAP-User Lesezugriff hat
- Prüfe die SAP-Systemverbindung

### UML-Diagramm ist leer
- Prüfe, ob das Paket Klassen enthält
- Schaue in die `metadata.json` für Details
- Prüfe die Console-Ausgabe während des Exports

### MCP-Tool findet Diagramm nicht
- Stelle sicher, dass der Export erfolgreich war
- Prüfe den Pfad: `sap-exports/<PAKETNAME>/uml/<PAKETNAME>_uml.puml`
- Verwende ggf. den `base_dir` Parameter

## Nächste Schritte

- Nutze die exportierten Klassen für Code-Analysen
- Generiere Dokumentation aus den UML-Diagrammen
- Importiere die PlantUML-Dateien in Tools wie Enterprise Architect
- Erstelle automatische Reports aus der `metadata.json`
