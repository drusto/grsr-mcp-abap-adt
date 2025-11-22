#!/usr/bin/env node
import * as path from 'path';
import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';
import { makeAdtRequest, getBaseUrl, return_error } from './lib/utils.js';
import { getConfig } from './index.js';
import * as convert from 'xml-js';

// Load environment variables
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

interface ClassInfo {
    name: string;
    source: string;
    uri: string;
}

interface PackageObject {
    OBJECT_TYPE: string;
    OBJECT_NAME: string;
    OBJECT_DESCRIPTION?: string;
    OBJECT_URI: string;
}

/**
 * Recursively get all subpackages and their content
 */
async function getPackageContents(packageName: string, visited: Set<string> = new Set()): Promise<PackageObject[]> {
    // Avoid infinite loops
    if (visited.has(packageName)) {
        return [];
    }
    visited.add(packageName);

    console.log(`Fetching package contents for: ${packageName}`);

    try {
        const nodeContentsUrl = `${await getBaseUrl()}/sap/bc/adt/repository/nodestructure`;
        const encodedPackageName = encodeURIComponent(packageName);
        const nodeContentsParams = {
            parent_type: "DEVC/K",
            parent_name: encodedPackageName,
            withShortDescriptions: true
        };

        const response = await makeAdtRequest(nodeContentsUrl, 'POST', 30000, undefined, nodeContentsParams);
        const result = convert.xml2js(response.data, { compact: true });

        const nodes = result["asx:abap"]?.["asx:values"]?.DATA?.TREE_CONTENT?.SEU_ADT_REPOSITORY_OBJ_NODE || [];
        const objects = (Array.isArray(nodes) ? nodes : [nodes]).filter(node =>
            node.OBJECT_NAME?._text && node.OBJECT_URI?._text
        ).map(node => ({
            OBJECT_TYPE: node.OBJECT_TYPE._text,
            OBJECT_NAME: node.OBJECT_NAME._text,
            OBJECT_DESCRIPTION: node.DESCRIPTION?._text,
            OBJECT_URI: node.OBJECT_URI._text
        }));

        let allObjects: PackageObject[] = [...objects];

        // Recursively get subpackages
        const subpackages = objects.filter(obj => obj.OBJECT_TYPE === 'DEVC/K');
        for (const subpkg of subpackages) {
            const subObjects = await getPackageContents(subpkg.OBJECT_NAME, visited);
            allObjects = [...allObjects, ...subObjects];
        }

        return allObjects;
    } catch (error) {
        console.error(`Error fetching package ${packageName}:`, error);
        return [];
    }
}

/**
 * Get class source code
 */
async function getClassSource(className: string): Promise<string | null> {
    try {
        console.log(`  Fetching class source: ${className}`);
        const encodedClassName = encodeURIComponent(className);
        const url = `${await getBaseUrl()}/sap/bc/adt/oo/classes/${encodedClassName}/source/main`;
        const response = await makeAdtRequest(url, 'GET', 30000);
        return response.data;
    } catch (error) {
        console.error(`  Error fetching class ${className}:`, error);
        return null;
    }
}

/**
 * Parse ABAP class to extract UML information
 */
function parseClassForUML(className: string, source: string): string {
    const lines = source.split('\n');
    let plantUMLCode = `class ${className} {\n`;

    let inPublicSection = false;
    let inProtectedSection = false;
    let inPrivateSection = false;

    for (const line of lines) {
        const trimmedLine = line.trim().toUpperCase();

        // Section markers
        if (trimmedLine.startsWith('PUBLIC SECTION')) {
            inPublicSection = true;
            inProtectedSection = false;
            inPrivateSection = false;
            continue;
        } else if (trimmedLine.startsWith('PROTECTED SECTION')) {
            inPublicSection = false;
            inProtectedSection = true;
            inPrivateSection = false;
            continue;
        } else if (trimmedLine.startsWith('PRIVATE SECTION')) {
            inPublicSection = false;
            inProtectedSection = false;
            inPrivateSection = true;
            continue;
        }

        // Extract methods
        if (trimmedLine.includes('METHODS ') || trimmedLine.includes('CLASS-METHODS ')) {
            const visibility = inPublicSection ? '+' : inProtectedSection ? '#' : '-';
            const isStatic = trimmedLine.includes('CLASS-METHODS');

            // Extract method name
            let methodName = '';
            const methodMatch = line.match(/(?:CLASS-)?METHODS\s+(\w+)/i);
            if (methodMatch) {
                methodName = methodMatch[1];
                const staticMarker = isStatic ? '{static} ' : '';
                plantUMLCode += `  ${visibility} ${staticMarker}${methodName}()\n`;
            }
        }

        // Extract attributes
        if (trimmedLine.includes('DATA ') || trimmedLine.includes('CLASS-DATA ')) {
            const visibility = inPublicSection ? '+' : inProtectedSection ? '#' : '-';
            const isStatic = trimmedLine.includes('CLASS-DATA');

            // Extract attribute name and type
            const dataMatch = line.match(/(?:CLASS-)?DATA\s+(\w+)\s+TYPE\s+(\w+)/i);
            if (dataMatch) {
                const attrName = dataMatch[1];
                const attrType = dataMatch[2];
                const staticMarker = isStatic ? '{static} ' : '';
                plantUMLCode += `  ${visibility} ${staticMarker}${attrName}: ${attrType}\n`;
            }
        }
    }

    plantUMLCode += '}\n';
    return plantUMLCode;
}

/**
 * Extract relationships between classes
 */
function extractRelationships(className: string, source: string, allClasses: Set<string>): string[] {
    const relationships: string[] = [];
    const lines = source.split('\n');

    for (const line of lines) {
        const trimmedLine = line.trim().toUpperCase();

        // Look for inheritance
        const inheritMatch = line.match(/INHERITING FROM\s+(\w+)/i);
        if (inheritMatch) {
            const parentClass = inheritMatch[1];
            if (allClasses.has(parentClass)) {
                relationships.push(`${parentClass} <|-- ${className}`);
            }
        }

        // Look for interface implementation
        const interfaceMatch = line.match(/INTERFACES\s+(\w+)/i);
        if (interfaceMatch) {
            const interfaceName = interfaceMatch[1];
            if (allClasses.has(interfaceName)) {
                relationships.push(`${interfaceName} <|.. ${className}`);
            }
        }

        // Look for associations (TYPE REF TO)
        const refMatches = line.matchAll(/TYPE REF TO\s+(\w+)/gi);
        for (const match of refMatches) {
            const refClass = match[1];
            if (allClasses.has(refClass) && refClass !== className) {
                relationships.push(`${className} --> ${refClass}`);
            }
        }
    }

    return relationships;
}

/**
 * Main export function
 */
async function exportPackageUML(packageName: string, outputDir: string) {
    console.log(`Starting export of package: ${packageName}`);
    console.log(`Output directory: ${outputDir}`);

    // Create output directories
    const classesDir = path.join(outputDir, 'classes');
    const umlDir = path.join(outputDir, 'uml');

    await fs.mkdir(classesDir, { recursive: true });
    await fs.mkdir(umlDir, { recursive: true });

    // Get all package contents recursively
    console.log('\n=== Fetching package structure ===');
    const allObjects = await getPackageContents(packageName);

    // Filter for classes and interfaces
    const classes = allObjects.filter(obj =>
        obj.OBJECT_TYPE === 'CLAS/OC' || obj.OBJECT_TYPE === 'INTF/OI'
    );

    console.log(`\nFound ${classes.length} classes/interfaces`);

    // Fetch and save all classes
    console.log('\n=== Fetching class sources ===');
    const classInfos: ClassInfo[] = [];

    for (const cls of classes) {
        const source = await getClassSource(cls.OBJECT_NAME);
        if (source) {
            // Save to file
            const fileName = `${cls.OBJECT_NAME}.abap`;
            const filePath = path.join(classesDir, fileName);
            await fs.writeFile(filePath, source, 'utf-8');
            console.log(`  Saved: ${fileName}`);

            classInfos.push({
                name: cls.OBJECT_NAME,
                source: source,
                uri: cls.OBJECT_URI
            });
        }
    }

    // Generate PlantUML diagram
    console.log('\n=== Generating PlantUML diagram ===');
    let plantUML = '@startuml\n';
    plantUML += `title Package: ${packageName}\n\n`;

    // Add all classes
    const classNames = new Set(classInfos.map(c => c.name));
    const allRelationships: string[] = [];

    for (const classInfo of classInfos) {
        plantUML += parseClassForUML(classInfo.name, classInfo.source);
        plantUML += '\n';

        // Extract relationships
        const relationships = extractRelationships(classInfo.name, classInfo.source, classNames);
        allRelationships.push(...relationships);
    }

    // Add relationships (remove duplicates)
    const uniqueRelationships = [...new Set(allRelationships)];
    for (const rel of uniqueRelationships) {
        plantUML += rel + '\n';
    }

    plantUML += '@enduml\n';

    // Save PlantUML file
    const umlFileName = `${packageName}_uml.puml`;
    const umlFilePath = path.join(umlDir, umlFileName);
    await fs.writeFile(umlFilePath, plantUML, 'utf-8');

    console.log(`\nPlantUML diagram saved: ${umlFilePath}`);

    // Save metadata
    const metadata = {
        package: packageName,
        exportDate: new Date().toISOString(),
        classCount: classInfos.length,
        classes: classInfos.map(c => ({
            name: c.name,
            uri: c.uri,
            file: `${c.name}.abap`
        }))
    };

    const metadataPath = path.join(outputDir, 'metadata.json');
    await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');

    console.log(`\n=== Export complete ===`);
    console.log(`Classes exported: ${classInfos.length}`);
    console.log(`Classes directory: ${classesDir}`);
    console.log(`UML diagram: ${umlFilePath}`);
    console.log(`Metadata: ${metadataPath}`);
}

// CLI interface
const args = process.argv.slice(2);
if (args.length < 1) {
    console.log('Usage: npm run export-package <PACKAGE_NAME> [OUTPUT_DIR]');
    console.log('Example: npm run export-package Z_MY_PACKAGE ./output');
    process.exit(1);
}

const packageName = args[0];
const outputDir = args[1] || path.join(process.cwd(), 'sap-exports', packageName);

exportPackageUML(packageName, outputDir)
    .then(() => {
        console.log('\nExport successful!');
        process.exit(0);
    })
    .catch((error) => {
        console.error('\nExport failed:', error);
        process.exit(1);
    });
