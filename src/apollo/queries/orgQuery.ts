import gql from "graphql-tag"

export const CREATE_ORG = gql`
	mutation createOrg($CreateOrgInput: CreateOrgInput!) {
		createOrg(input: $CreateOrgInput) {
			name
			email
			phone
			website
			description
			_id
		}
	}
`

export const UPDATE_ORG = gql`
	mutation updateOrganization($UpdateInput: UpdateInput!) {
		updateOrganization(input: $UpdateInput) {
			_id
			image
			name
			email
			phone
			website
			description
			country
			city
		}
	}
`

export const GET_ORGANIZATIONS = gql`
	query getUserOrganizations($ID: ID!) {
		getUserOrganizations(id: $ID) {
			_id
			image
			author
			name
			email
			description
			phone
			followers
			following
			followers
			following
			operators {
				role
			}
			facebook
			linkedIn
			instagram
			twitter
			country
			city
			website
			__typename
		}
	}
`

export const GET_ORGANIZATION = gql`
	query getOrganzation($ID: ID!) {
		getOrganzation(id: $ID) {
			_id
			image
			coverImage
			author
			name
			email
			description
			phone
			followers
			following
			followers
			following
			operators {
				role
				userId
			}
			facebook
			linkedIn
			instagram
			twitter
			category
			subCategory
			country
			city
			website
			__typename
		}
	}
`

export const ADD_OPERATOR = gql`
	mutation addOperator($CreateOperator: CreateOperator!) {
		addOperator(input: $CreateOperator) {
			image
			operators {
				role
				userId
			}
		}
	}
`
export const DELETE_OPERATOR = gql`
	mutation deleteOperator($DeleteOperator: DeleteOperator!) {
		deleteOperator(input: $DeleteOperator) {
			image
			operators {
				role
				userId
			}
		}
	}
`
export const DELETE_ORG = gql`
	mutation deleteOrganization($id: ID!) {
		deleteOrganization(id: $id) {
			image
			_id
		}
	}
`
export const EDIT_OPERATOR = gql`
	mutation editOperator($CreateOperator: CreateOperator!) {
		editOperator(input: $CreateOperator) {
			image
			_id
			operators {
				userId
				role
			}
		}
	}
`
export const ACTIVITIES = gql`
	query getOrgActivities($page: Int!, $limit: Int!, $orgId: ID!){
    getOrgActivities(page: $page, limit: $limit, orgId: $orgId){
			activities{
				text
				authorId{
					name
					image
				}
				
			}
		}
  }
`

// Organisation payout account (Settings > Profile and Wallet while the organisation is active).
export const ORG_BANK_DETAILS = gql`
	query getOrganizationBankDetails($orgId: ID!) {
		getOrganizationBankDetails(orgId: $orgId) {
			country
			bankName
			accountNumber
			accountName
			bankCode
			bankDetailsVerified
		}
	}
`

export const ORG_AVAILABLE_BANKS = gql`
	query getOrganizationAvailableBanks($orgId: ID!, $country: String) {
		getOrganizationAvailableBanks(orgId: $orgId, country: $country) {
			name
			code
		}
	}
`

export const UPDATE_ORG_BANK = gql`
	mutation updateOrganizationBankDetails($input: UpdateOrganizationBankInput!) {
		updateOrganizationBankDetails(input: $input) {
			country
			bankName
			accountNumber
			accountName
			bankCode
			bankDetailsVerified
		}
	}
`

/**
 * The organisation's "Taking requests" switch (public). Separate from GET_ORGANIZATION so a server without the
 * field fails only this small query (the page then shows nothing extra).
 */
export const GET_ORG_REQUESTS = gql`
	query getOrganzationRequests($ID: ID!) {
		getOrganzation(id: $ID) {
			_id
			acceptingRequests
		}
	}
`
