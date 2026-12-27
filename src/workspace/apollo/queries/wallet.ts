import { gql } from "@apollo/client"


export const VERIFY_BANK_ACCOUNT = gql`
  mutation verifyBankAccount($account_number: String!, $code: String!, $country: String){
    verifyBankAccount(account_number: $account_number, code: $code, country: $country){
      account_number
      account_name
    }
  }
`


export const GET_BANKS = gql`
 query getBanks($country: String) {
  getBanks(country: $country){
    name
    code
    slug
    country
    currency
  }
 }
`

// Whether the current account may use the wallet, and on what terms. The frontend
// gates every wallet surface (nav entry, balance actions, funding, withdrawal,
// bank details) on `available`. `reason`/`message` explain a block; `currency`
// and `payoutProvider` drive currency-aware funding and payout.
export const WALLET_AVAILABILITY = gql`
  query walletAvailability($ownerId: ID, $country: String) {
    walletAvailability(ownerId: $ownerId, country: $country) {
      available
      country
      countryName
      currency
      payoutProvider
      reason
      message
      enforced
      supportedCountries {
        code
        name
        currency
      }
    }
  }
`

export const SUPPORTED_WALLET_COUNTRIES = gql`
  query supportedWalletCountries {
    supportedWalletCountries {
      code
      name
      currency
    }
  }
`

export const GET_AVAILABLE_BANKS = gql`
  query getAvailableBanks($country: String) {
    getAvailableBanks(country: $country) {
      name
      code
      slug
      country
    }
  }
`

export const GET_ORGANIZATION_AVAILABLE_BANKS = gql`
  query getOrganizationAvailableBanks($orgId: ID!, $country: String) {
    getOrganizationAvailableBanks(orgId: $orgId, country: $country) {
      name
      code
      slug
      country
    }
  }
`
export const GET_WALLET = gql`
  query wallet($id: String! ){
    wallet(id: $id){
      balance
      currency
      reconciliationRequired
      accounts { provider currency balance withdrawable }
      userId{
        _id
        name
      }
    }
  }
`

export const GET_TRANSACTIONS = gql`
  query walletTx($userId: ID!, $page: Int!, $limit: Int!){
    walletTx(userId: $userId, page: $page, limit: $limit){
      tx{
        amount
        currency
        paymentMethod
        status
        walletId
        isInflow
      }
    }
  }
`

export const WiTHDRAW = gql`
  mutation requestWithdraw($userId: ID, $orgId: ID, $amount: Float!, $provider: String, $country: String, $quoteToken: String ){
    requestWithdraw(userId: $userId, orgId: $orgId, amount: $amount, provider: $provider, country: $country, quoteToken: $quoteToken)
  }
`

export const GET_WITHDRAWALS = gql`
  query getWithdrawals($userId: ID!, $page: Int!, $limit: Int!) {
    getWithdrawals(userId: $userId, page: $page, limit: $limit) {
      withdrawals { amount currency payoutAmount payoutCurrency exchangeRate feeAmount feeCurrency payoutRoundingAmount provider payoutProvider status providerReference failureReason reversed createdAt }
      totalPages
    }
  }
`

export const FUND_WALLET = gql`
  mutation fundWallet($userId: ID!, $amount: Float!, $provider: String, $reference: String, $country: String) {
    fundWallet(userId: $userId, amount: $amount, provider: $provider, reference: $reference, country: $country) {
      balance
    }
  }
`

export const UPDATE_USER_BANK_DETAILS = gql`
  mutation updateUserBankDetails($input: UpdateUserBankInput) {
    updateUserBankDetails(input: $input) {
      name
      email
      bankName
      accountNumber
      accountName
      bankCode
      accountType
    }
  }
`

export const GET_ORGANIZATION_BANK_DETAILS = gql`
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

export const UPDATE_ORGANIZATION_BANK_DETAILS = gql`
  mutation updateOrganizationBankDetails($input: UpdateOrganizationBankInput!) {
    updateOrganizationBankDetails(input: $input) {
      bankName
      accountNumber
      accountName
      bankCode
      bankDetailsVerified
    }
  }
`

export const ADD_PAYMENT_METHOD = gql`
  mutation addPaymentMethod($input: PaymentMethodInput) {
    addPaymentMethod(input: $input) {
      _id
      type
      details
      provider
      isVerified
      isDefault
    }
  }
`
