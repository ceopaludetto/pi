type ContentBlock = {
	type: string;
	text?: string;
};

export function joinTextContent(content: readonly ContentBlock[]): string {
	return content
		.flatMap((block) => (block.type === "text" && block.text !== undefined ? [block.text] : []))
		.join("\n");
}
