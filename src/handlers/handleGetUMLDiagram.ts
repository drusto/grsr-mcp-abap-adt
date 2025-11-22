import { McpError, ErrorCode } from '../lib/utils.js';
import * as fs from 'fs/promises';
import * as path from 'path';

export async function handleGetUMLDiagram(args: any) {
    try {
        if (!args?.package_name) {
            throw new McpError(ErrorCode.InvalidParams, 'Package name is required');
        }

        const packageName = args.package_name;
        const baseDir = args.base_dir || path.join(process.cwd(), 'sap-exports');

        // Construct the path to the UML diagram
        const umlFilePath = path.join(baseDir, packageName, 'uml', `${packageName}_uml.puml`);

        // Check if file exists
        try {
            await fs.access(umlFilePath);
        } catch {
            throw new McpError(
                ErrorCode.InvalidRequest,
                `UML diagram not found for package ${packageName}. Expected path: ${umlFilePath}`
            );
        }

        // Read the UML file
        const umlContent = await fs.readFile(umlFilePath, 'utf-8');

        // Also read metadata if available
        const metadataPath = path.join(baseDir, packageName, 'metadata.json');
        let metadata = null;
        try {
            const metadataContent = await fs.readFile(metadataPath, 'utf-8');
            metadata = JSON.parse(metadataContent);
        } catch {
            // Metadata is optional
        }

        return {
            isError: false,
            content: [{
                type: 'text',
                text: JSON.stringify({
                    package: packageName,
                    umlDiagram: umlContent,
                    metadata: metadata,
                    filePath: umlFilePath
                }, null, 2)
            }]
        };

    } catch (error) {
        return {
            isError: true,
            content: [{
                type: 'text',
                text: `Error: ${error instanceof Error ? error.message : String(error)}`
            }]
        };
    }
}
