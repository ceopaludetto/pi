type Property
	= | string
		| number
		| boolean
		| undefined
		| readonly Property[]
		| ((...parameters: never[]) => unknown)
		| { readonly [name: string]: Property };

/** A stand-in for a Pi object of which a test needs a few members; reading any other member is a bug in the test. */
export function fake<Target>(properties: Readonly<Record<string, Property>>): Target {
	return Object.assign(Object.create(null), properties);
}
