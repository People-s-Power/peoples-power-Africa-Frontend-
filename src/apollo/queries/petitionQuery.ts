import gql from "graphql-tag"

export const GET_PETITION = gql`
	query getPetitions {
		getPetitions {
				aim
				addedFrom
				author {
					_id
					name
					email
					description
					image
				}
				asset{
					url
					type
				}
				body
				category
				createdAt
				__typename
				endorsements {
					body
				}
				excerpt
				_id
				image
				likes {
					_id
					name
					email
					image
				}
				comments{
					_id
					content
					authorName
					authorId
					authorImage
					authorEmail
					
					replies{
						_id
					content
					authorName
					authorId
					authorImage
					authorEmail
					createdAt
					likes
					}
					likes
					createdAt
				}
				numberOfPaidEndorsementCount
				numberOfPaidViewsCount
				promoted
				shares
				slug
				status
				target
				title
				updatedAt
				views
			
		}
	}
`

export const GET_ACTIVE_PETITION = gql`
	query getActivePetitions {
		getActivePetitions {
			aim
			addedFrom
			authorId
			authorImg
			authorName
			body
			category
			createdAt
			endorsements {
				body
			}
			excerpt
			id
			image
			likes
			numberOfPaidEndorsementCount
			numberOfPaidViewsCount
			promoted
			slug
			status
			target
			title
			updatedAt
			views
		}
	}
`

export const MY_PETITION = gql`
	query myPetition($authorId: ID!) {
		myPetition(authorId: $authorId) {
			_id
			title
			image
			aim
			body
			target
			views
			shares
			slug
			createdAt
			endorsements{
				id	
			}
			numberOfPaidViewsCount
			asset{
				url
				type
  	  }
			comments{
        _id
        content
        authorName
        authorId
        authorImage
        authorEmail
        replies{
          _id
        content
        authorName
        authorId
        authorImage
        authorEmail
        likes
        createdAt
        }
        likes
        createdAt
      }
			likes{
				_id
				name
			}
			promoted
			views
			category
			region
			author{
				 _id
					name
					email
					image
			}
			updates{
				body
				image
				createdAt
			}
		}
	}
`
export const SINGLE_PETITION = gql`
	query getPetition($slug: String!) {
		getPetition(slug: $slug) {
			_id
    title
    image
    aim
    body
    target
		asset{
			url
			type
		}
    slug
    comments{
			_id
			content
			authorName
			authorId
			authorImage
			authorEmail
			
			replies{
				_id
			content
			authorName
			authorId
			authorImage
			authorEmail
			likes
			createdAt
			}
			likes
			createdAt
		}
    likes{
      _id
      name
    }
    promoted
    views
    category
    region
    author{
       _id
        name
        email
        image
    }
    updates{
      body
      image
			asset{
				url
				type
			}
      createdAt
			_id
    }
		}
	}
`
export const SINGLE_PETITION_ID = gql`
	query getPetitionByID($id: ID!) {
		getPetitionByID(id: $id) {
			aim
				addedFrom
				author {
					_id
					name
					email
					description
					image
				}
				asset{
					url
					type
				}
				body
				category
				createdAt
				__typename
				endorsements {
					body
				}
				excerpt
				_id
				image
				likes {
					_id
					name
					email
					image
				}
				comments{
					_id
					content
					authorName
					authorId
					authorImage
					authorEmail
					
					replies{
						_id
					content
					authorName
					authorId
					authorImage
					authorEmail
					createdAt
					likes
					}
					likes
					createdAt
				}
				numberOfPaidEndorsementCount
				numberOfPaidViewsCount
				promoted
				shares
				slug
				status
				target
				title
				updatedAt
				views
		}
	}
`
export const DELETE_PETITION = gql`
mutation deletePetition($id: ID!) {
		deletePetition(id: $id) {
			_id
		}
	}
`
/**
 * Signing a petition = creating an Endorsement (backend `createEndorsement`).
 * The signer is the signed-in account; `orgId` signs as that organisation.
 */
export const CREATE_ENDORSEMENT = gql`
	mutation createEndorsement($input: EndorsementInput) {
		createEndorsement(input: $input) {
			id
			body
			authorId
			authorName
			authorImage
			actorType
			createdAt
			petition {
				_id
				endorsementCount
			}
		}
	}
`

/** Signature count and recent signers of one petition. */
export const PETITION_SIGNATURES = gql`
	query petitionSignatures($slug: String!) {
		getPetition(slug: $slug) {
			_id
			endorsementCount
			endorsements {
				id
				authorId
				authorName
				authorImage
				actorType
				body
				createdAt
			}
		}
	}
`

export const HAS_SIGNED_PETITION = gql`
	query hasSignedPetition($petitionId: ID!, $orgId: ID) {
		hasSignedPetition(petitionId: $petitionId, orgId: $orgId)
	}
`

/** Petitions the member (or the organisation in `orgId`) has signed, newest first. */
export const MY_SIGNED_PETITIONS = gql`
	query mySignedPetitions($orgId: ID) {
		mySignedPetitions(orgId: $orgId) {
			id
			signedAt
			actorType
			petition {
				_id
				title
				slug
				target
				status
				image
				endorsementCount
				asset {
					url
					type
				}
				author {
					_id
					name
					image
				}
			}
		}
	}
`
